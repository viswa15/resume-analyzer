// backend/tests/documentParser.test.js
const JSZip = require('jszip');
const { extractResumeText, detectFormat, DOCX_MIME } = require('../services/documentParser');

// Builds the smallest valid .docx: a content-types file, the package relationship and one paragraph.
const buildDocx = async (paragraphs) => {
  const zip = new JSZip();
  zip.file('[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + `<Override PartName="/word/document.xml" ContentType="${DOCX_MIME.replace('.document', '.document.main+xml')}"/></Types>`);
  zip.file('_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = paragraphs.map((text) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml',
    '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    + `<w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
};

describe('detectFormat', () => {
  it('recognises PDF and DOCX by MIME type', () => {
    expect(detectFormat('application/pdf', 'x')).toBe('pdf');
    expect(detectFormat(DOCX_MIME, 'x')).toBe('docx');
  });

  it('falls back to the extension when the browser sends a generic MIME type', () => {
    expect(detectFormat('application/octet-stream', 'CV.DOCX')).toBe('docx');
    expect(detectFormat('application/octet-stream', 'cv.pdf')).toBe('pdf');
  });

  it('rejects other formats, including legacy .doc', () => {
    expect(detectFormat('application/msword', 'cv.doc')).toBeNull();
    expect(detectFormat('text/plain', 'cv.txt')).toBeNull();
  });
});

describe('extractResumeText', () => {
  it('extracts the text of a DOCX file', async () => {
    const buffer = await buildDocx(['Jane Doe', 'Senior Engineer at Acme']);
    const text = await extractResumeText({ buffer, mimetype: DOCX_MIME, originalname: 'cv.docx' });
    expect(text).toContain('Jane Doe');
    expect(text).toContain('Senior Engineer at Acme');
  });

  it('returns a 422 for a corrupt DOCX instead of throwing a raw error', async () => {
    await expect(extractResumeText({ buffer: Buffer.from('not a zip'), mimetype: DOCX_MIME, originalname: 'cv.docx' }))
      .rejects.toMatchObject({ statusCode: 422 });
  });

  it('returns a 415 for an unsupported format', async () => {
    await expect(extractResumeText({ buffer: Buffer.from('x'), mimetype: 'text/plain', originalname: 'cv.txt' }))
      .rejects.toMatchObject({ statusCode: 415 });
  });
});
