import { z } from 'zod';
export const entitySchema = z.enum([
  'owners',
  'drivers',
  'vehicles',
  'assignments',
  'badges',
  'logs',
]);
export type Entity = z.infer<typeof entitySchema>;
export const entityTables = {
  owners: 'owners',
  drivers: 'drivers',
  vehicles: 'vehicles',
  assignments: 'driver_assignments',
  badges: 'vehicle_badges',
  logs: 'notification_logs',
} as const;
const text = z.string().trim().max(200).nullable().optional();
const date = z.iso.date().nullable().optional();
const id = z.coerce.number().int().positive();
const status = z.enum(['active', 'inactive']).default('active');
const person = {
  person_id: id.optional(),
  full_name: z.string().trim().min(1).max(200),
  phone: text,
  email: z
    .union([z.email(), z.literal('')])
    .nullable()
    .optional(),
  identity_number: text,
  identity_issued_date: date,
  identity_issued_place: text,
  date_of_birth: date,
  address: text,
};
export const ownerSchema = z
  .object({
    ...person,
    owner_code: z.string().trim().min(1).max(40),
    joined_date: date,
    status,
    notes: text,
  })
  .strict();
export const driverSchema = z
  .object({
    ...person,
    driver_code: z.string().trim().min(1).max(40),
    license_number: text,
    license_class: text,
    license_expiry_date: date,
    status,
    notes: text,
  })
  .strict();
export const vehicleSchema = z
  .object({
    vehicle_code: z.string().trim().min(1).max(40),
    license_plate: z.string().min(1).max(40),
    owner_id: id,
    transport_type: z.enum(['passenger', 'cargo']),
    vehicle_type: text,
    brand: text,
    model: text,
    manufacture_year: z.coerce
      .number()
      .int()
      .min(1900)
      .max(2100)
      .nullable()
      .optional(),
    chassis_number: text,
    engine_number: text,
    seating_capacity: z.coerce
      .number()
      .int()
      .nonnegative()
      .nullable()
      .optional(),
    payload_capacity_kg: z.coerce.number().nonnegative().nullable().optional(),
    joined_date: date,
    inspection_expiry_date: date,
    contact_phone: text,
    status: z.enum(['active', 'inactive', 'suspended']).default('active'),
    notes: text,
  })
  .strict();
export const assignmentSchema = z
  .object({
    vehicleId: id,
    driverId: id,
    startDate: z.iso.date(),
    endDate: date,
    replacesAssignmentId: id.optional(),
    notes: z.string().max(2000).optional(),
  })
  .strict();
export const badgeSchema = z
  .object({
    vehicleId: id,
    badgeNumber: z.string().trim().min(1).max(64),
    badgeType: z.string().trim().min(1).max(64),
    issueDate: z.iso.date(),
    expiryDate: z.iso.date(),
    issuingAuthority: z.string().max(200).optional(),
    notes: z.string().max(2000).optional(),
  })
  .strict();
export const settingsSchema = z
  .object({
    reminder_days: z.number().int().min(0).max(365),
    daily_check_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:00$/),
    recipient_user_ids: z.array(z.string().min(1)).max(100),
    time_zone: z.literal('Asia/Ho_Chi_Minh').default('Asia/Ho_Chi_Minh'),
    channel: z.literal('in_app').default('in_app'),
  })
  .strict();
export const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(150).default(''),
  sort: z.string().max(40).default('id'),
  direction: z.enum(['asc', 'desc']).default('desc'),
  status: z.string().max(32).optional(),
  vehicleId: id.optional(),
  ownerId: id.optional(),
  current: z.enum(['true', 'false']).optional(),
  expiry: z.enum(['valid', 'expiring', 'expired', 'expires_today']).optional(),
});
