import { parsePluginApplication, parsePluginRuntime, validatePluginPostOrder, validatePluginPostChange, type PluginApplicationRegistrationScope, type PluginRuntimeRegistrationScope } from '@platform/extensions';
import manifest from '../manifest.json' with { type: 'json' };

export const registration = Object.freeze({
  registerApplication(scope: PluginApplicationRegistrationScope) {
    scope.register(parsePluginApplication(manifest.application, manifest.key), {
      operations: {
        async 'text-analysis.analyze'(input, context) {
          context.signal.throwIfAborted();
          const text = input.text as string;
          const words = await context.applyFilters('text-analysis.words', text.split(/\s+/u));
          if (!Array.isArray(words) || words.some((value) => typeof value !== 'string')) throw new TypeError('The word filter returned an invalid result.');
          const output = { words: words.length, characters: Array.from(text).length, within_limit: words.length <= Number(context.settings.word_limit) };
          if (!context.host) throw new TypeError('The record host is unavailable.');
          await context.host.call('plugin.records.create', { tableKey: 'analyses', values: { ...output, note: '' } });
          await context.doAction('text-analysis.analyzed', output);
          await context.host.call('plugin.tasks.enqueue', { key: 'text-analysis.verify',
            payload: { words: output.words, characters: output.characters },
            deduplicationKey: `analysis:${context.idempotencyKey}` });
          context.signal.throwIfAborted();
          return output;
        },
      },
      hooks: {
        'text-analysis.words'(value, context) {
          context.signal.throwIfAborted();
          if (!Array.isArray(value)) throw new TypeError('The word filter input is invalid.');
          return value.filter((word) => typeof word === 'string' && word.length > 0);
        },
        'text-analysis.analyzed'(value, context) {
          context.signal.throwIfAborted();
          if (!value || typeof value !== 'object') throw new TypeError('The analysis event is invalid.');
        },
      },
    });
  },
  registerRuntime(scope: PluginRuntimeRegistrationScope) {
    scope.register(parsePluginRuntime(manifest.runtime, manifest.key), {
      tasks: {
        async 'text-analysis.verify'(input, context) {
          context.signal.throwIfAborted();
          const clock = await context.host.call('core.clock.read', {});
          const settings = await context.host.call('plugin.settings.read', {});
          if (!Number.isFinite(Date.parse(clock.now)) || !context.idempotencyKey) throw new TypeError('The verification context is invalid.');
          context.signal.throwIfAborted();
          return { within_limit: Number(input.words) <= Number(settings.values.word_limit), checked_at: clock.now };
        },
      },
      hooks: {
        'text-analysis.post-order'(projection, context) {
          context.signal.throwIfAborted();
          const source = validatePluginPostOrder(projection);
          return { ids: [...source.ids].reverse() };
        },
        'text-analysis.post-change'(projection, context) {
          context.signal.throwIfAborted();
          validatePluginPostChange(projection);
        },
      },
    });
  },
});
