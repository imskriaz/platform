import { flattenFields, matchesTextConditionGroup } from '@platform/field';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { notificationDelivery } from '@platform/api/notifications/service';
import type { NotificationDeliveryContract } from '@platform/api/notifications/types';
import type { TenantContext } from '@platform/api/tenancy';
import type { FormDefinition, FormSubmissionReceipt, NormalizedFormAnswer } from './types.ts';
import { notificationsInput, webhooksInput } from './validation.ts';
import { InvalidStoredFormError } from './errors.ts';
import { renderFormText } from './text-templates.ts';
import { submissionValues, answerInput } from './submission-values.ts';
import { notificationAttachmentLimits } from '@platform/notification-contracts';

export async function queueFormNotifications(
  client: PoolClient,
  tenant: TenantContext,
  form: FormDefinition,
  receipt: FormSubmissionReceipt,
  answers: readonly NormalizedFormAnswer[],
  delivery?: Pick<NotificationDeliveryContract, 'prepareQueuedNotification' | 'reservePreparedQueuedInTransaction'>,
  privateAnswers: readonly NormalizedFormAnswer[] = answers,
): Promise<void> {
  if (receipt.replayed) return;
  let notifications: ReturnType<typeof notificationsInput>;
  const fields = new Set(flattenFields(form.schema.groups).filter((field) => !field.input.remove_field).map((field) => field.key));
  const fileFields = new Set(flattenFields(form.schema.groups).filter((field) => fields.has(field.key) && field.field_type === 'file').map((field) => field.key));
  let webhooks: ReturnType<typeof webhooksInput>;
  try {
    notifications = notificationsInput(form.notifications ?? [], fields, fileFields);
    webhooks = webhooksInput(form.webhooks ?? [], new Set([...fields].filter((key) => !fileFields.has(key))));
  }
  catch { throw new InvalidStoredFormError(); }
  if (!notifications.some((item) => item.enabled) && !webhooks.some((item) => item.enabled)) return;
  const values = submissionValues(answers);
  const applicable = notifications.filter((item) => item.enabled && (!item.condition || matchesTextConditionGroup(item.condition.match, item.condition.conditions, values)));
  if (!applicable.length && !webhooks.some((item) => item.enabled)) return;
  const sender = delivery ?? notificationDelivery();
  const source = { owner: 'forms', resourceId: form.id, eventId: receipt.submission_key };
  const expiresAt = new Date(Math.min(Date.now() + 7 * 24 * 60 * 60_000,
    Date.parse(receipt.submitted_at) + Math.min(form.retention_days ?? 7, 7) * 24 * 60 * 60_000));
  for (const notification of applicable) {
    const subject = renderFormText(notification.subject, form, fields, values, 240).replace(/[\r\n]/gu, ' ');
    const body = renderFormText(notification.body, form, fields, values, 8_000);
    const selected = new Set(notification.attachments ?? []);
    const attachments = [...new Set(privateAnswers.filter((answer) => selected.has(answer.fieldKey)).map((answer) => {
      const id = Array.isArray(answer.valueJson) && answer.valueJson.length === 1 ? answer.valueJson[0] : undefined;
      if (typeof id !== 'string') throw new InvalidStoredFormError();
      return id;
    }))].map((id) => ({ id }));
    if (attachments.length > notificationAttachmentLimits.maximumCount) throw new InvalidStoredFormError();
    if (attachments.length) {
      const sizes = await client.query<{ size_bytes: string }>(`SELECT size_bytes::TEXT FROM form_attachment
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND submission_key=$4::UUID
          AND id=ANY($5::UUID[]) AND state='claimed'`, [tenant.network_id, tenant.site_id, form.id, receipt.submission_key, attachments.map(({ id }) => id)]);
      const bytes = sizes.rows.map((row) => Number(row.size_bytes));
      if (bytes.length !== attachments.length || bytes.some((size) => !Number.isSafeInteger(size) || size < 1 || size > notificationAttachmentLimits.maximumFileBytes)
        || bytes.reduce((sum, size) => sum + size, 0) > notificationAttachmentLimits.maximumTotalBytes) throw new InvalidStoredFormError();
    }
    for (const recipient of notification.to) {
      const key = createHash('sha256').update(JSON.stringify([
        tenant.network_id, tenant.site_id, form.id, receipt.submission_key, notification.key, recipient,
      ])).digest('hex');
      const prepared = await sender.prepareQueuedNotification(tenant, {
        type: 'mail', recipient, subject, body,
        notificationType: 'forms.submission', visibility: 'delivery_only', sensitive: true,
        deliveryMode: 'queued', idempotencyKey: `forms.submission.${key}`,
        source, expiresAt, ...(attachments.length ? { attachments } : {}),
      });
      await sender.reservePreparedQueuedInTransaction(client, tenant, prepared);
    }
  }
  for (const webhook of webhooks.filter((item) => item.enabled)) {
    const selected = new Set(webhook.fields);
    const body = JSON.stringify({ type: 'forms.submission', form_id: form.id, submission_key: receipt.submission_key, submitted_at: receipt.submitted_at,
      answers: privateAnswers.filter((answer) => selected.has(answer.fieldKey) && !fileFields.has(answer.fieldKey)).map(answerInput) });
    const key = createHash('sha256').update(JSON.stringify([tenant.network_id, tenant.site_id, form.id, receipt.submission_key, webhook.key, webhook.destination])).digest('hex');
    const prepared = await sender.prepareQueuedNotification(tenant, {
      type: 'crm.webhook', recipient: webhook.destination, body, notificationType: 'forms.webhook',
      visibility: 'delivery_only', sensitive: true, deliveryMode: 'queued', source, expiresAt, idempotencyKey: `forms.webhook.${key}`,
    });
    await sender.reservePreparedQueuedInTransaction(client, tenant, prepared);
  }
}
