// backend/validators/savedSearchValidators.js
const { z } = require('zod');

const optionalPositiveInt = z.number().int().positive().max(100_000_000).nullable().optional();

const createSavedSearchSchema = z.object({
  name: z.string().trim().max(120).optional(),
  what: z.string().trim().min(2, 'Enter a role or keywords to save this search.').max(200),
  location: z.string().trim().max(120).optional().transform((value) => value || null),
  maxDaysOld: optionalPositiveInt,
  salaryMin: optionalPositiveInt,
  salaryMax: optionalPositiveInt,
  employmentType: z.enum(['full_time', 'part_time', 'contract', 'permanent']).nullable().optional(),
  alertsEnabled: z.boolean().optional(),
});

const updateSavedSearchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  alertsEnabled: z.boolean().optional(),
}).refine((body) => body.name !== undefined || body.alertsEnabled !== undefined, {
  message: 'Nothing to update.',
});

module.exports = { createSavedSearchSchema, updateSavedSearchSchema };
