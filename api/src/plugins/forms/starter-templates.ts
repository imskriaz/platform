import { createFieldDefinition, createFieldGroupDefinition, type FieldGroupDefinition } from '@platform/field';

// Published version keys are immutable: change a definition by adding a new key.
export const formStarterTemplateKeys = ['contact-v1', 'feedback-v1', 'registration-v1'] as const;
export type FormStarterTemplateKey = typeof formStarterTemplateKeys[number];

const templates = Object.freeze([
  Object.freeze({ key: 'contact-v1' as const, label: 'Contact form', description: 'Collect a name, email address, and message.', field_count: 3 }),
  Object.freeze({ key: 'feedback-v1' as const, label: 'Feedback form', description: 'Collect a rating and feedback, with an optional email address.', field_count: 3 }),
  Object.freeze({ key: 'registration-v1' as const, label: 'Registration form', description: 'Collect attendee details and registration preferences.', field_count: 4 }),
]);

export function listFormStarterTemplates() {
  return { items: templates.map((template) => ({ ...template })) };
}

export function isFormStarterTemplateKey(value: unknown): value is FormStarterTemplateKey {
  return typeof value === 'string' && formStarterTemplateKeys.some((key) => key === value);
}

export function formStarterTemplate(key: FormStarterTemplateKey): { groups: FieldGroupDefinition[]; description: string } {
  const name = () => createFieldDefinition({ key: 'name', label: 'Name', input: { required: true }, general: { width: 6 } });
  const email = (required: boolean) => createFieldDefinition({ key: 'email', label: 'Email', field_type: 'email', input: { required }, general: { width: 6 } });
  const fields = key === 'contact-v1'
    ? [name(), email(true), createFieldDefinition({ key: 'message', label: 'Message', field_type: 'textarea', sort_order: 2, input: { required: true } })]
    : key === 'feedback-v1'
      ? [createFieldDefinition({ key: 'rating', label: 'Rating', field_type: 'select', input: { required: true }, options: { type: 'entries', entries: [1, 2, 3, 4, 5].map((number) => ({ value: String(number), label: String(number) })) } }), createFieldDefinition({ key: 'feedback', label: 'Feedback', field_type: 'textarea', input: { required: true } }), email(false)]
      : [name(), email(true), createFieldDefinition({ key: 'attendance', label: 'Attendance', field_type: 'select', input: { required: true }, options: { type: 'entries', entries: [{ value: 'in-person', label: 'In person' }, { value: 'online', label: 'Online' }] } }), createFieldDefinition({ key: 'notes', label: 'Notes', field_type: 'textarea' })];
  fields.forEach((field, index) => { field.sort_order = index; });
  const group = createFieldGroupDefinition({ key: 'page_1', label: 'Page 1', fields });
  group.step = { key: 'page_1_step', label: 'Page 1', sort_order: 0 };
  return { groups: [group], description: templates.find((template) => template.key === key)!.description };
}
