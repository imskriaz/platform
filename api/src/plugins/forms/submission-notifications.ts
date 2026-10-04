import { flattenFields, matchesTextConditionGroup } from '@platform/field';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { notificationDelivery } from '../../core/channels/service.ts';
import type { NotificationDeliveryContract } from '../../core/channels/types.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { FormDefinition, FormSubmissionReceipt, NormalizedFormAnswer } from './types.ts';
import { notificationsInput } from './validation.ts';
import { InvalidStoredFormError } from './errors.ts';
import { renderFormText } from './text-templates.ts';
import { submissionValues } from './submission-values.ts';

export async function queueFormNotifications(
  client: PoolClient,
  tenant: TenantContext,
  form: FormDefinition,
  receipt: FormSubmissionReceipt,
  answers: readonly NormalizedFormAnswer[],
  delivery?: Pick<NotificationDeliveryContract, 'prepareQueuedNotification' | 'reservePreparedQueuedInTransaction'>,
): Promise<void> {
  if (receipt.replayed) return;
  let notifications: ReturnType<typeof notificationsInput>;
  const fields = new Set(flattenFields(form.schema.groups).filter((field) => !field.input.remove_field).map((field) => field.key));
  try {
    notifications = notificationsInput(form.notifications ?? [], fields);
  }
  catch { throw new InvalidStoredFormError(); }
  if (!notifications.some((item) => item.enabled)) return;
  const values = submissionValues(answers);
  const applicable = notifications.filter((item) => item.enabled && (!item.condition || matchesTextConditionGroup(item.condition.match, item.condition.conditions, values)));
  if (!applicable.length) return;
  const sender = delivery ?? notificationDelivery();
  for (const notification of applicable) {
    const subject = renderFormText(notification.subject, form, fields, values, 240).replace(/[\r\n]/gu, ' ');
    const body = renderFormText(notification.body, form, fields, values, 8_000);
    for (const recipient of notification.to) {
      const key = createHash('sha256').update(JSON.stringify([
        tenant.network_id, tenant.site_id, form.id, receipt.submission_key, notification.key, recipient,
      ])).digest('hex');
      const prepared = await sender.prepareQueuedNotification(tenant, {
        type: 'mail', recipient, subject, body,
        notificationType: 'forms.submission', visibility: 'delivery_only', sensitive: true,
        deliveryMode: 'queued', idempotencyKey: `forms.submission.${key}`,
      });
      await sender.reservePreparedQueuedInTransaction(client, tenant, prepared);
    }
  }
}
