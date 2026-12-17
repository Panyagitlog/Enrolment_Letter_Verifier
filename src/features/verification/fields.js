// Single source of truth for the required fields, label aliases and status vocabulary.
// Nothing here depends on Electron, React or the DOM, so it is shared by renderer, main process and tests.

export const FIELDS = [
  { key: "enrolmentNumber", label: "Enrolment Number", kind: "id" },
  { key: "studentName", label: "Student Name", kind: "text" },
  { key: "aadhaarNumber", label: "Aadhaar Number", kind: "aadhaar" },
  { key: "programName", label: "Program Name", kind: "text" },
  { key: "commencement", label: "Commencement", kind: "date" },
  { key: "expectedCompletion", label: "Expected Completion", kind: "date" },
];
export const FIELD_KEYS = FIELDS.map((f) => f.key);
export const FIELD_BY_KEY = Object.fromEntries(FIELDS.map((f) => [f.key, f]));

/** Excel headings (compared after lower-casing and removing non-alphanumerics). */
export const EXCEL_HEADER_ALIASES = {
  enrolmentNumber: ["enrolment number", "enrollment number", "enrolment no", "enrollment no", "enrolment id", "enrollment id", "enrolment", "enrollment", "enrolment num", "enrollment num"],
  studentName: ["student name", "name of student", "name of the student", "candidate name", "student full name", "full name"],
  aadhaarNumber: ["aadhaar number", "aadhar number", "aadhaar no", "aadhar no", "aadhaar", "aadhar", "aadhaar card number", "aadhar card number", "aadhaar card no", "aadhar card no", "aadhaar id", "uid"],
  programName: ["program name", "programme name", "program", "programme", "course name", "course", "name of program", "name of programme"],
  commencement: ["commencement", "commencement date", "date of commencement", "start date", "program start date", "programme start date", "program commencement", "programme commencement"],
  expectedCompletion: ["expected completion", "expected completion date", "expected date of completion", "completion date", "end date", "program end date", "programme end date", "expected end date", "date of completion"],
};

/** Labels recognised inside a letter. `colon: true` = only accepted when followed by ':' (generic words). */
export const LETTER_LABELS = {
  enrolmentNumber: [{ text: "Enrolment Number" }, { text: "Enrollment Number" }, { text: "Enrolment No" }, { text: "Enrollment No" }, { text: "Enrolment ID" }, { text: "Enrollment ID" }, { text: "Enrolment", colon: true }, { text: "Enrollment", colon: true }],
  studentName: [{ text: "Student Name" }, { text: "Name of the Student" }, { text: "Name of Student" }, { text: "Candidate Name" }, { text: "Name", colon: true }],
  aadhaarNumber: [{ text: "Aadhaar Number" }, { text: "Aadhar Number" }, { text: "Aadhaar No" }, { text: "Aadhar No" }, { text: "Aadhaar Card Number" }, { text: "Aadhaar", colon: true }, { text: "Aadhar", colon: true }],
  programName: [{ text: "Program Name" }, { text: "Programme Name" }, { text: "Name of Program" }, { text: "Name of Programme" }, { text: "Course Name" }, { text: "Program", colon: true }, { text: "Programme", colon: true }, { text: "Course", colon: true }],
  commencement: [{ text: "Date of Commencement" }, { text: "Commencement Date" }, { text: "Program Start Date" }, { text: "Programme Start Date" }, { text: "Start Date" }, { text: "Commencement" }],
  expectedCompletion: [{ text: "Expected Date of Completion" }, { text: "Expected Completion Date" }, { text: "Expected Completion" }, { text: "Date of Completion", colon: true }, { text: "Completion Date" }, { text: "End Date" }],
};

/** Labels of other letter fields. Never extracted, but they terminate a value. */
export const STOP_LABELS = ["Program Code", "Programme Code", "Course Code", "Batch", "Batch Code", "Duration", "Employer", "Company", "Company Name", "Location", "Centre", "Center", "Training Partner", "Date of Birth", "DOB", "Gender", "Mobile", "Mobile Number", "Email", "Email ID", "Address", "Father Name", "Mother Name", "Date", "Ref", "Reference", "Reference No", "Place", "Level", "Sector", "Stipend"];

export const STATUS = {
  VERIFIED: "VERIFIED — 0 ERRORS",
  MISMATCH: "MISMATCH FOUND",
  MISSING_PDF: "MISSING DATA IN PDF",
  MISSING_EXCEL: "MISSING DATA IN EXCEL",
  NOT_FOUND: "STUDENT NOT FOUND IN EXCEL",
  DUP_ENROLMENT: "DUPLICATE ENROLMENT NUMBER",
  DUP_PDF: "DUPLICATE PDF DOCUMENT",
  OCR_REVIEW: "OCR REVIEW REQUIRED",
  INVALID: "INVALID DATA FORMAT",
  UNREADABLE: "UNREADABLE PDF",
  PROCESSING_ERROR: "PROCESSING ERROR",
};
export const ALL_STATUSES = Object.values(STATUS);

export const STATUS_FOLDER = {
  [STATUS.VERIFIED]: "Verified",
  [STATUS.MISMATCH]: "Mismatches",
  [STATUS.INVALID]: "Mismatches",
  [STATUS.MISSING_PDF]: "Missing_Data",
  [STATUS.MISSING_EXCEL]: "Missing_Data",
  [STATUS.NOT_FOUND]: "Missing_Data",
  [STATUS.DUP_ENROLMENT]: "Missing_Data",
  [STATUS.DUP_PDF]: "Missing_Data",
  [STATUS.OCR_REVIEW]: "OCR_Review",
  [STATUS.UNREADABLE]: "Processing_Errors",
  [STATUS.PROCESSING_ERROR]: "Processing_Errors",
};

export const FIELD_RESULT = {
  MATCH: "match", MISMATCH: "mismatch", MISSING_PDF: "missing_in_pdf", MISSING_EXCEL: "missing_in_excel", MISSING_BOTH: "missing_in_both",
  INVALID_PDF: "invalid_in_pdf", INVALID_EXCEL: "invalid_in_excel", OCR_REVIEW: "ocr_review", NOT_COMPARED: "not_compared",
};
export const FIELD_RESULT_LABEL = {
  match: "Match", mismatch: "Mismatch", missing_in_pdf: "Missing in PDF", missing_in_excel: "Missing in Excel", missing_in_both: "Missing in both",
  invalid_in_pdf: "Invalid format (PDF)", invalid_in_excel: "Invalid format (Excel)", ocr_review: "OCR review needed", not_compared: "Not compared",
};

export const CORE_FIELDS = ["aadhaarNumber"];
export const FULL_FIELDS = ["aadhaarNumber", "programName", "commencement", "expectedCompletion"];

export const DEFAULT_VERIFY_SETTINGS = {
  reviewLowConfidence: true,
  ocrConfidenceThreshold: 80,
  dateOrder: "DMY",
  aadhaarChecksum: "warn",
  /** Compared besides enrolment number (primary key) and student name. Default = exactly 3 fields. */
  activeFields: CORE_FIELDS,
};
