import { defineMigration } from '@nocobase/db';

export default defineMigration({
  name: '202612110001_create_fleet_collections',
  async up({ builder }) {
    await builder.createCollection('persons', (c) => {
      c.naming({ underscored: false }).title('Hồ sơ cá nhân');
      c.increments('id');
      c.string('full_name', { length: 200 }).notNull();
      c.string('phone', { length: 32 });
      c.string('email', { length: 254 });
      c.string('identity_number', { length: 32 });
      c.date('identity_issued_date');
      c.string('identity_issued_place', { length: 200 });
      c.date('date_of_birth');
      c.text('address');
      c.text('notes');
      c.enum('status', { values: ['active', 'inactive'] }).notNull().defaultTo('active');
      c.datetimeTz('created_at').notNull();
      c.datetimeTz('updated_at').notNull();
    });

    await builder.createCollection('owners', (c) => {
      c.naming({ underscored: false }).title('Chủ xe');
      c.increments('id');
      c.string('owner_code', { length: 40 }).notNull().unique();
      c.integer('person_id').unsigned().notNull().unique();
      c.date('joined_date');
      c.enum('status', { values: ['active', 'inactive'] }).notNull().defaultTo('active');
      c.text('notes');
      c.belongsTo('person', 'persons', { index: false })
        .foreignKey('person_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('drivers', (c) => {
      c.naming({ underscored: false }).title('Tài xế');
      c.increments('id');
      c.string('driver_code', { length: 40 }).notNull().unique();
      c.integer('person_id').unsigned().notNull().unique();
      c.string('license_number', { length: 40 });
      c.string('license_class', { length: 20 });
      c.date('license_expiry_date');
      c.enum('status', { values: ['active', 'inactive'] }).notNull().defaultTo('active');
      c.text('notes');
      c.belongsTo('person', 'persons', { index: false })
        .foreignKey('person_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('vehicles', (c) => {
      c.naming({ underscored: false }).title('Phương tiện');
      c.increments('id');
      c.string('vehicle_code', { length: 40 }).notNull().unique();
      c.string('license_plate', { length: 24 }).notNull().unique();
      c.integer('owner_id').unsigned().notNull();
      c.enum('transport_type', { values: ['passenger', 'cargo'] }).notNull();
      c.string('vehicle_type', { length: 100 });
      c.string('brand', { length: 100 });
      c.string('model', { length: 100 });
      c.integer('manufacture_year');
      c.string('chassis_number', { length: 64 });
      c.string('engine_number', { length: 64 });
      c.integer('seating_capacity');
      c.decimal('payload_capacity_kg', { precision: 12, scale: 2 });
      c.date('joined_date');
      c.date('inspection_expiry_date');
      c.string('contact_phone', { length: 32 });
      c.enum('status', { values: ['active', 'inactive', 'suspended'] }).notNull().defaultTo('active');
      c.text('notes');
      c.datetimeTz('created_at').notNull();
      c.datetimeTz('updated_at').notNull();
      c.belongsTo('owner', 'owners')
        .foreignKey('owner_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('driver_assignments', (c) => {
      c.naming({ underscored: false }).title('Phân công tài xế');
      c.increments('id');
      c.integer('vehicle_id').unsigned().notNull();
      c.integer('driver_id').unsigned().notNull();
      c.date('start_date').notNull();
      c.date('end_date');
      c.enum('status', { values: ['active', 'ended', 'cancelled'] }).notNull().defaultTo('active');
      c.text('notes');
      c.index(['vehicle_id', 'start_date']);
      c.belongsTo('vehicle', 'vehicles', { index: false })
        .foreignKey('vehicle_id').targetKey('id').constraints(true).onDelete('restrict');
      c.belongsTo('driver', 'drivers')
        .foreignKey('driver_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('vehicle_badges', (c) => {
      c.naming({ underscored: false }).title('Phù hiệu phương tiện');
      c.increments('id');
      c.integer('vehicle_id').unsigned().notNull();
      c.string('badge_number', { length: 64 }).notNull();
      c.string('badge_type', { length: 64 }).notNull();
      c.date('issue_date').notNull();
      c.date('expiry_date').notNull();
      c.string('issuing_authority', { length: 200 });
      c.boolean('is_current').notNull().defaultTo(false);
      c.integer('previous_badge_id').unsigned().unique();
      c.text('notes');
      c.datetimeTz('created_at').notNull();
      c.datetimeTz('updated_at').notNull();
      c.index(['vehicle_id', 'is_current']);
      c.index(['is_current', 'expiry_date']);
      c.belongsTo('vehicle', 'vehicles', { index: false })
        .foreignKey('vehicle_id').targetKey('id').constraints(true).onDelete('restrict');
      c.belongsTo('previous_badge', 'vehicle_badges', { index: false })
        .foreignKey('previous_badge_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('notification_logs', (c) => {
      c.naming({ underscored: false }).title('Lịch sử gửi');
      c.increments('id');
      c.integer('vehicle_id').unsigned().notNull();
      c.integer('badge_id').unsigned().notNull();
      c.string('notification_type', { length: 32 }).notNull().defaultTo('badge_expiry');
      c.integer('reminder_days').notNull();
      c.string('recipient', { length: 190 }).notNull();
      c.string('channel', { length: 32 }).notNull().defaultTo('in_app');
      c.text('message').notNull();
      c.datetimeTz('sent_at');
      c.enum('status', { values: ['pending', 'sent', 'failed'] }).notNull().defaultTo('pending');
      c.text('error_message');
      c.unique(['badge_id', 'notification_type', 'reminder_days', 'recipient', 'channel']);
      c.belongsTo('vehicle', 'vehicles')
        .foreignKey('vehicle_id').targetKey('id').constraints(true).onDelete('restrict');
      c.belongsTo('badge', 'vehicle_badges', { index: false })
        .foreignKey('badge_id').targetKey('id').constraints(true).onDelete('restrict');
    });

    await builder.createCollection('fleet_settings', (c) => {
      c.naming({ underscored: false }).title('Cấu hình đội xe');
      c.string('key', { length: 32 }).primary().notNull();
      c.integer('reminder_days').notNull().defaultTo(15);
      c.time('daily_check_time').notNull().defaultTo('08:00:00');
      c.string('time_zone', { length: 64 }).notNull().defaultTo('Asia/Ho_Chi_Minh');
      c.enum('channel', { values: ['in_app'] }).notNull().defaultTo('in_app');
      c.json('recipient_user_ids');
    });
  },
  async down({ builder, repository }) {
    await builder.dropCollection('fleet_settings');
    await builder.dropCollection('notification_logs');
    // Clear self-references in the table being removed so SQLite can drop it.
    await repository('vehicle_badges').updateMany({
      all: true,
      values: { previous_badge_id: null },
    });
    await builder.dropCollection('vehicle_badges');
    await builder.dropCollection('driver_assignments');
    await builder.dropCollection('vehicles');
    await builder.dropCollection('drivers');
    await builder.dropCollection('owners');
    await builder.dropCollection('persons');
  },
});
