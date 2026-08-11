import { AdminWorkspace } from './AdminWorkspace';
import { surfaceRoleDefinitions } from './surfaceRoles';

export function RolesWorkspace({ area }: { area: 'platform' | 'network' }) {
  return (
    <AdminWorkspace
      title="Roles"
      description={area === 'platform'
        ? 'Review the default role model and its disclosure boundary.'
        : 'Review the role defaults applied within the current Network.'}
      help="Role labels disclose only the authority relevant to the current surface. Higher authority is never revealed on a lower surface."
      action={null}
    >
      <div className="overflow-x-auto border border-[var(--border-strong)] bg-white shadow-sm">
        <table className="w-full min-w-[620px] text-left text-sm">
          <caption className="sr-only">Effective role defaults</caption>
          <thead className="border-b border-[var(--border-strong)] text-xs text-[var(--text-secondary)]">
            <tr>
              <th className="h-9 px-3" scope="col">Role</th>
              <th className="h-9 px-3" scope="col">Visible scope</th>
              <th className="h-9 px-3" scope="col">Principal</th>
              <th className="h-9 px-3" scope="col">Source</th>
            </tr>
          </thead>
          <tbody>
            {surfaceRoleDefinitions.map((definition) => (
              <tr key={definition.role} className="h-10 border-t border-[var(--border)] even:bg-slate-50/60">
                <td className="px-3 font-semibold capitalize">{definition.role}</td>
                <td className="px-3">{definition.scope}</td>
                <td className="px-3">{definition.principal}</td>
                <td className="px-3">Platform default</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-[var(--text-secondary)]">
        Network overrides are added only for capabilities with an explicit permission contract. No override is currently stored.
      </p>
    </AdminWorkspace>
  );
}
