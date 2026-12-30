export const projects = {
  dml: {
    name: "Design Management Library",
    url: "https://design-library-arbaz.onrender.com",
  },
  claimsaathi: {
    name: "ClaimSaathi",
    url: "https://claimsaathi-arbaz.onrender.com",
  },
} as const;

export function getProject(key: string) {
  return key === "dml" || key === "claimsaathi" ? projects[key] : null;
}
