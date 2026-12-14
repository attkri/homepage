const archivedIssues = {
  "02": [24, 25, 26, 27, 28],
  "03": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29],
  "04": [2, 4, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
  "05": [1, 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 26],
  "06": [5],
  "07": [21],
  "08": [11],
};

export const newsArchiveRedirects = Object.fromEntries(
  Object.entries(archivedIssues).flatMap(([month, days]) =>
    days.map((day) => [
      `/news/2026-${month}-${String(day).padStart(2, "0")}`,
      "/news/jahreshighlights-2026/",
    ]),
  ),
);
