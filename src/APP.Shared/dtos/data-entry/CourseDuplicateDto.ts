export type CourseDuplicateRow = {
  batchId: string;
  rowIndex: number;
  rowCount: number;
  universityKey: string;
  programmeName: string | null;
  intakeInfo: string | null;
};

/** Two or more staging rows with the same university + degree + course name. */
export type CourseDuplicateGroup = {
  batchId: string;
  uniName: string;
  degreeName: string;
  courseName: string;
  rows: CourseDuplicateRow[];
};
