import { createFieldDefinition, type FieldDefinition } from '@platform/field';

const full = { width: 12 as const };
const half = { width: 6 as const };

export const siteConfigurationFields = Object.freeze({
  name: field('name', 'Site name', 'text', true, full),
  tagline: field('tagline', 'Tagline', 'text', false, full),
  administration_email: field('administration_email', 'Administration email', 'email', false, half),
  phone: field('phone', 'Site phone number', 'phone', false, half, '+8801234567890'),
  locale: selectField('locale', 'Primary Language', half),
  timezone: selectField('timezone', 'Time Zone', half),
  url: field(
    'url',
    'Canonical Site URL',
    'url',
    true,
    full,
    'https://alumni.example.org/community',
    'Use the full canonical address, including an optional port and path prefix.',
  ),
  status: selectField('status', 'Status', half),
  date_format: field('date_format', 'Date format', 'text', true, half),
});

export const siteSettingsFields = Object.freeze({
  site_title: field('site_title', 'Site Title', 'text', true, full),
  tagline: field(
    'tagline',
    'Tagline',
    'text',
    false,
    full,
    '',
    'In a few words, explain what this Site is about.',
  ),
  administration_email: field(
    'administration_email',
    'Administration Email Address',
    'email',
    false,
    half,
    '',
    'This address is used for Site administration notices.',
  ),
  phone: field(
    'phone',
    'Site Phone Number',
    'phone',
    false,
    half,
    '+8801234567890',
    'Optional. Use international format, beginning with + and the country code.',
  ),
  status: selectField(
    'status',
    'Status',
    half,
    'Private Sites require an active member session before pages or public API resources are shown.',
  ),
  primary_locale: selectField(
    'primary_locale',
    'Primary Language',
    half,
    'The primary language uses addresses without a language prefix.',
  ),
  timezone: selectField(
    'timezone',
    'Time Zone',
    half,
    'Choose a city in the same timezone as this Site.',
  ),
  date_format: field('date_format', 'Date Format', 'text', true, half),
  time_format: selectField('time_format', 'Time format', half),
  week_starts_on: selectField('week_starts_on', 'Week starts on', half),
});

export const networkSettingsFields = Object.freeze({
  network_name: field('network_name', 'Network Name', 'text', true, full),
  phone: field(
    'phone',
    'Network Phone Number',
    'phone',
    false,
    half,
    '+8801234567890',
    'Optional. Use international format, beginning with + and the country code.',
  ),
  locale: selectField(
    'locale',
    'Primary Language',
    half,
    'New Site forms start with this language. Existing Sites keep their own Site setting.',
  ),
  timezone: selectField(
    'timezone',
    'Time Zone',
    half,
    'New Site forms start with this timezone. Existing Sites keep their own Site setting.',
  ),
});

export const networkConfigurationFields = Object.freeze({
  name: field('name', 'Network name', 'text', true, full),
  phone: field('phone', 'Network phone number', 'phone', false, full, '+8801234567890'),
  default_locale: selectField('default_locale', 'Primary Language', half),
  default_timezone: selectField('default_timezone', 'Time Zone', half),
  status: selectField('status', 'Status', full),
  parent_network_id: selectField(
    'parent_network_id',
    'Parent Network',
    full,
    'This places the Network in the hierarchy. Leave blank for a top-level Network.',
  ),
  network_id: selectField('network_id', 'Network', full),
  network_search: field('network_search', 'Search Networks', 'text', false, full, 'Search Networks'),
});

export const permalinkSettingsFields = Object.freeze({
  structure: field(
    'structure',
    'Permalink structure',
    'text',
    false,
    full,
    '/%postname%/',
    'Use tokens such as %year%, %post_id%, and %postname%. Leave empty for plain ID links.',
  ),
  category_base: field(
    'category_base',
    'Category base',
    'text',
    false,
    half,
    'category',
    'Optional word used before category archive addresses.',
  ),
  tag_base: field(
    'tag_base',
    'Tag base',
    'text',
    false,
    half,
    'tag',
    'Optional word used before tag archive addresses.',
  ),
});

export const notificationSettingsFields = Object.freeze({
  status: selectField('status', 'Delivery status', full),
  endpoint_url: field(
    'endpoint_url',
    'Provider endpoint',
    'url',
    true,
    full,
    'https://provider.example/v1/send',
    'Use the exact HTTPS send endpoint without credentials or query parameters.',
  ),
  sender_identity: field(
    'sender_identity',
    'Sender identity',
    'text',
    false,
    full,
    '',
    'Use an identity already approved by the provider.',
  ),
  timeout_ms: field(
    'timeout_ms',
    'Request timeout (milliseconds)',
    'number',
    true,
    half,
    '1000',
    'Allowed range: 250–5000 ms.',
  ),
  credential_action: choiceField(
    'credential_action',
    'Credential action',
    'radio',
    'Credentials are write-only. Keeping the current value never sends it back to the browser.',
  ),
  credential: field(
    'credential',
    'New credential',
    'password',
    true,
    full,
    '',
    'Paste the provider credential. It will not be shown again after saving.',
  ),
});

export const managedConnectionFields = Object.freeze({
  method: choiceField('method', 'Choose how to link', 'radio'),
  phone: field(
    'phone',
    'Account phone number',
    'phone',
    false,
    full,
    '+8801712345678',
    'Include the country code. Spaces and punctuation are accepted.',
  ),
});

export const userEditorFields = Object.freeze({
  display_name: field('display_name', 'Display name', 'text', true, full),
  email: field('email', 'Email', 'email', true, half),
  phone: field('phone', 'Phone', 'phone', false, half, '+8801234567890'),
  status: selectField('status', 'Account status', half),
  locale: field('locale', 'Locale', 'text', true, half),
  timezone: field('timezone', 'Timezone', 'text', true, half),
  network: selectField('network', 'Network', full),
  site: selectField('site', 'Site', full),
  role: selectField('role', 'Role', half),
  membership_status: selectField('membership_status', 'Status', half),
});

export const addressTypeField = selectField('address_type', 'Type', full);

export const urlAliasField = field(
  'url_alias',
  'URL alias',
  'url',
  true,
  full,
  'https://community.example.org',
);

function selectField(
  key: string,
  label: string,
  general: { width: 6 | 12 },
  description = '',
): FieldDefinition {
  return createFieldDefinition({
    key,
    label,
    field_type: 'select',
    general: { ...general, description },
  });
}

function choiceField(
  key: string,
  label: string,
  fieldType: 'radio',
  description = '',
): FieldDefinition {
  return createFieldDefinition({
    key,
    label,
    field_type: fieldType,
    general: { ...full, description },
  });
}

function field(
  key: string,
  label: string,
  fieldType: 'text' | 'email' | 'phone' | 'url' | 'number' | 'password',
  required: boolean,
  general: { width: 6 | 12 },
  placeholder = '',
  description = '',
): FieldDefinition {
  return createFieldDefinition({
    key,
    label,
    field_type: fieldType,
    general: { ...general, description, placeholder },
    input: { required },
  });
}
