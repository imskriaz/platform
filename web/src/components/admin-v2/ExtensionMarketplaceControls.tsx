import type { ExtensionUpdateChannel } from '@platform/extensions';

type Translate = (message: string) => string;

export function ExtensionReleaseChannelSelect({
  channel,
  disabled = false,
  compact = false,
  onChange,
  translate,
}: Readonly<{
  channel: ExtensionUpdateChannel;
  disabled?: boolean;
  compact?: boolean;
  onChange: (channel: ExtensionUpdateChannel) => void;
  translate: Translate;
}>) {
  return <label className={`flex items-center gap-2 text-sm${compact ? '' : ' mb-3'}`}>
    {translate('Release channel')}
    <select
      className={`${compact ? 'h-8' : 'h-9'} border border-[var(--border-strong)] bg-[var(--surface)] px-2`}
      value={channel}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as ExtensionUpdateChannel)}
    >
      <option value="stable">{translate('Stable')}</option>
      <option value="beta">{translate('Beta')}</option>
    </select>
  </label>;
}

export function ExtensionUpdateControls({
  autoUpdate,
  channel,
  disabled,
  onChange,
  translate,
}: Readonly<{
  autoUpdate: boolean;
  channel: ExtensionUpdateChannel;
  disabled: boolean;
  onChange: (next: Readonly<{ autoUpdate: boolean; channel: ExtensionUpdateChannel }>) => void;
  translate: Translate;
}>) {
  return <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
    <ExtensionReleaseChannelSelect channel={channel} disabled={disabled} compact translate={translate} onChange={(nextChannel) => onChange({ autoUpdate, channel: nextChannel })} />
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={autoUpdate} disabled={disabled} onChange={(event) => onChange({ autoUpdate: event.target.checked, channel })} />
      {translate('Enable auto-updates')}
    </label>
  </div>;
}
