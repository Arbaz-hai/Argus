import {afterEach, expect, it, vi} from "vitest";
import {readApi} from "./gateway";

afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals()});
it("recovers during a gateway cold start",async()=>{
  vi.useFakeTimers();
  const request=vi.fn().mockResolvedValueOnce(new Response("",{status:502})).mockResolvedValueOnce(new Response("ok"));
  vi.stubGlobal("fetch",request);
  const response=readApi("/api/health");
  await vi.runAllTimersAsync();
  expect((await response).status).toBe(200);
  expect(request).toHaveBeenCalledTimes(2);
});
it("does not retry permanent errors",async()=>{
  const request=vi.fn().mockResolvedValue(new Response("",{status:404}));
  vi.stubGlobal("fetch",request);
  expect((await readApi("/api/not-found")).status).toBe(404);
  expect(request).toHaveBeenCalledTimes(1);
});

it("waits through a temporary HTML page on the JSON API",async()=>{
  vi.useFakeTimers();
  const request=vi.fn()
    .mockResolvedValueOnce(new Response("<html>Starting</html>",{headers:{"content-type":"text/html"}}))
    .mockResolvedValueOnce(Response.json({status:"ok"}));
  vi.stubGlobal("fetch",request);
  const result=readApi("/api/health");
  await vi.runAllTimersAsync();
  expect(await (await result).json()).toEqual({status:"ok"});
  expect(request).toHaveBeenCalledTimes(2);
});
