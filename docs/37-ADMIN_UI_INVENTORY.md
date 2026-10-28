# Admin UI control inventory

The shared Radix control layer is the authority for repeated interactive UI. The inventory is kept at source level so new route work cannot silently add a second control skin. Counts below are the baseline inventory before the current list and comment-control convergence; rerun the same source search after each migration batch.

| Surface | Native controls found | Shared controls | Reuse decision |
| --- | ---: | ---: | --- |
| Admin workspaces and lists | 148 buttons, 63 inputs, 47 selects, 16 textareas | 438 Buttons, 149 shared fields | Shared Button/Input/Textarea/Checkbox/Card primitives own treatment; list selection and pagination reuse them. |
| Notifications, comments, Profile, Memberships | Inline moderation, filters, settings fields | Shared admin primitives plus Radix dialogs/tabs | Keep semantic row actions local; route controls through shared primitives. |
| Forms browser | Editor and respondent controls | Shared Core controls and Radix Themes root | Preserve form adapters and native file/browser semantics. |
| Core page builder and field builder | Builder-specific native selects and action buttons | Shared Core controls, Radix Tabs/Dialog/Popover | Builder layout CSS remains a bounded authoring surface; controls use Radix-backed primitives. |

Native exceptions are limited to file inputs and existing option trees that carry HTMLSelectElement refs. They are wrapped by `@platform/ui` where possible and retain the browser's keyboard, upload, and form behavior. New admin controls should use `Button`, `Input`, `Textarea`, `NativeSelect`, `Checkbox`, `Card`, and the shared Radix dialog/tab primitives rather than local skins.

The current migration removes the custom CVA control skin, applies one Radix Theme root to client and SSR pages, and consolidates list selection/pagination controls. Remaining raw controls are the next migration inventory, not a second visual authority.
