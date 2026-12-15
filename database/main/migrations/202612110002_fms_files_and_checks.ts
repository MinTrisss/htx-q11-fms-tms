import { defineMigration } from '@nocobase/db';

export default defineMigration({
  name: '202612110002_fms_files_and_checks',
  async up({ builder }) {
    await builder.createCollection('fmsFiles', (c) => {
      c.uuid('id').primary().notNull();
      c.string('disk', { length: 255 }).notNull();
      c.text('key').notNull();
      c.text('filename').notNull();
      c.string('ext', { length: 32 }).notNull();
      c.string('mimeType', { length: 255 }).notNull();
      c.bigInt('size').notNull();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
    });
    await builder.createCollection('fmsAttachments', (c) => {
      c.uuid('id').primary().notNull();
      c.string('entity').notNull();
      c.integer('recordId').notNull();
      c.uuid('fileId').notNull().unique();
      c.belongsTo('file', 'fmsFiles', { index: false }).foreignKey('fileId').targetKey('id').constraints(true).onDelete('restrict');
      c.index(['entity', 'recordId']);
    });
    await builder.createCollection('fmsChecks', (c) => {
      c.uuid('id').primary().notNull();
      c.string('source').notNull();
      c.string('status').notNull();
      c.datetime('startedAt').notNull();
      c.datetime('finishedAt');
      c.integer('examined').notNull().defaultTo(0);
      c.integer('submitted').notNull().defaultTo(0);
      c.integer('failed').notNull().defaultTo(0);
    });
  },
  async down({ builder }) {
    await builder.dropCollection('fmsChecks');
    await builder.dropCollection('fmsAttachments');
    await builder.dropCollection('fmsFiles');
  },
});
