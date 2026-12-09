// backend/services/documentParser.js
// Turns an uploaded resume file (PDF or DOCX) into plain text for the AI analysis.

const pdf = require('pdf-parse');
const mammoth = require('mammoth');
const ApiError = require('../utils/ApiError');

const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Works out the resume format from the MIME type, falling back to the file extension
 * (some browsers and OSes send DOCX as application/octet-stream).
 * @returns {'pdf' | 'docx' | null}
 */
const detectFormat = (mimetype = '', originalname = '') => {
  const name = originalname.toLowerCase();
  if (mimetype === PDF_MIME || name.endsWith('.pdf')) return 'pdf';
  if (mimetype === DOCX_MIME || name.endsWith('.docx')) return 'docx';
  return null;
};

/**
 * Extracts the text of a resume file.
 * @param {{ buffer: Buffer, mimetype?: string, originalname?: string }} file - A multer file.
 * @returns {Promise<string>} The extracted text.
 */
const extractResumeText = async ({ buffer, mimetype, originalname }) => {
  const format = detectFormat(mimetype, originalname);
  if (!format) {
    throw new ApiError(415, 'Invalid file type. Please upload a PDF or DOCX file.');
  }

  try {
    if (format === 'docx') {
      const { value } = await mammoth.extractRawText({ buffer });
      return value;
    }
    const data = await pdf(buffer);
    return data.text;
  } catch {
    // A corrupt or mislabelled file: tell the user instead of returning a 500.
    throw new ApiError(422, `Could not read this ${format.toUpperCase()} file. Is it damaged or password-protected?`);
  }
};

module.exports = { extractResumeText, detectFormat, PDF_MIME, DOCX_MIME };
