// backend/utils/promptRules.js
// Writing rules shared by every prompt whose output is shown to the user or
// copied into a resume or letter. Em dashes read as AI-written text, and
// Shortlist's own copy doesn't use them, so the AI shouldn't either.
const NO_EM_DASH_RULE =
  'Do not use em dashes (the long dash character) anywhere in the text you write. Use a comma, colon, period or parentheses instead.';

module.exports = { NO_EM_DASH_RULE };
