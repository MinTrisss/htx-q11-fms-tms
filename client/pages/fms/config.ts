export type Entity =
  'owners' | 'drivers' | 'vehicles' | 'assignments' | 'badges' | 'logs';
export type Row = Record<string, string | number | boolean | null | undefined>;
export interface FieldSpec {
  key: string;
  type?: 'date' | 'number' | 'textarea';
  required?: boolean;
  options?: string[];
  relation?: 'owners' | 'drivers' | 'vehicles' | 'assignments' | 'persons';
}
const field = (key: string, rest: Omit<FieldSpec, 'key'> = {}): FieldSpec => ({
  key,
  ...rest,
});
const person = [
  field('full_name', { required: true }),
  field('phone'),
  field('email'),
  field('identity_number'),
  field('identity_issued_date', { type: 'date' }),
  field('identity_issued_place'),
  field('date_of_birth', { type: 'date' }),
  field('address'),
];
const status = field('status', { options: ['active', 'inactive'] });
export const fields: Record<Entity, FieldSpec[]> = {
  owners: [
    field('owner_code', { required: true }),
    field('person_id', { relation: 'persons' }),
    ...person,
    field('joined_date', { type: 'date' }),
    status,
    field('notes', { type: 'textarea' }),
  ],
  drivers: [
    field('driver_code', { required: true }),
    field('person_id', { relation: 'persons' }),
    ...person,
    field('license_number'),
    field('license_class'),
    field('license_expiry_date', { type: 'date' }),
    status,
    field('notes', { type: 'textarea' }),
  ],
  vehicles: [
    field('vehicle_code', { required: true }),
    field('license_plate', { required: true }),
    field('owner_id', { required: true, relation: 'owners' }),
    field('transport_type', {
      required: true,
      options: ['passenger', 'cargo'],
    }),
    field('vehicle_type'),
    field('brand'),
    field('model'),
    field('manufacture_year', { type: 'number' }),
    field('chassis_number'),
    field('engine_number'),
    field('seating_capacity', { type: 'number' }),
    field('payload_capacity_kg', { type: 'number' }),
    field('joined_date', { type: 'date' }),
    field('inspection_expiry_date', { type: 'date' }),
    field('contact_phone'),
    field('status', { options: ['active', 'inactive', 'suspended'] }),
    field('notes', { type: 'textarea' }),
  ],
  assignments: [
    field('vehicleId', { required: true, relation: 'vehicles' }),
    field('driverId', { required: true, relation: 'drivers' }),
    field('startDate', { required: true, type: 'date' }),
    field('endDate', { type: 'date' }),
    field('replacesAssignmentId', { relation: 'assignments' }),
    field('notes', { type: 'textarea' }),
  ],
  badges: [
    field('vehicleId', { required: true, relation: 'vehicles' }),
    field('badgeNumber', { required: true }),
    field('badgeType', { required: true, options: ['passenger', 'cargo'] }),
    field('issueDate', { required: true, type: 'date' }),
    field('expiryDate', { required: true, type: 'date' }),
    field('issuingAuthority'),
    field('notes', { type: 'textarea' }),
  ],
  logs: [],
};
export const columns: Record<Entity, string[]> = {
  owners: ['owner_code', 'full_name', 'phone', 'status'],
  drivers: [
    'driver_code',
    'full_name',
    'license_number',
    'license_expiry_date',
    'status',
  ],
  vehicles: [
    'vehicle_code',
    'license_plate',
    'owner_id',
    'transport_type',
    'inspection_expiry_date',
    'status',
  ],
  assignments: ['vehicle_id', 'driver_id', 'start_date', 'end_date', 'status'],
  badges: [
    'vehicle_id',
    'badge_number',
    'issue_date',
    'expiry_date',
    'status',
    'is_current',
    'previous_badge_id',
  ],
  logs: ['vehicle_id', 'badge_id', 'reminder_days', 'status', 'sent_at'],
};
export const label = (r: Row) =>
  String(
    r.full_name
      ? `${(r.owner_code ?? r.driver_code) ? String(r.owner_code ?? r.driver_code) + ' · ' : ''}${String(r.full_name)}`
      : r.license_plate
        ? `${String(r.vehicle_code)} · ${String(r.license_plate)}`
        : `#${String(r.id)} · ${String(r.start_date ?? '')}`,
  );
