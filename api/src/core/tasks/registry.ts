import type { TaskHandler, TaskHandlerDefinition } from './types.ts';
import { MAX_TASK_TYPES, validateTaskType } from './validation.ts';

export class TaskRegistry {
  #handlers = new Map<string, TaskHandler>();
  #sealed = false;

  register(definition: TaskHandlerDefinition): void {
    if (this.#sealed) throw new Error('Task registry is sealed');
    validateTaskType(definition.taskType);
    if (this.#handlers.size >= MAX_TASK_TYPES) throw new Error('Task registry capacity reached');
    if (this.#handlers.has(definition.taskType)) throw new Error(`Task handler already registered: ${definition.taskType}`);
    this.#handlers.set(definition.taskType, definition.handle);
  }

  seal(): void { this.#sealed = true; }
  resolve(taskType: string): TaskHandler | undefined { return this.#handlers.get(taskType); }
  types(): readonly string[] { return Object.freeze([...this.#handlers.keys()].sort()); }
}
