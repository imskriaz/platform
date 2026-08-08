'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Users, Layers, Plus, AlertTriangle } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Input,
  Badge,
  RemoteDataContainer,
} from '@alumnicommons/ui';
import {
  useUsers,
  useSpaces,
  useCreateUser,
  useCreateSpace,
  CreateUserSchema,
  CreateSpaceSchema,
  CreateUserFormValues,
  CreateSpaceFormValues,
} from '@alumnicommons/api-client';

export default function DirectoryPage() {
  const [activeTab, setActiveTab] = React.useState<'users' | 'spaces'>('users');
  const [showUserModal, setShowUserModal] = React.useState(false);
  const [showSpaceModal, setShowSpaceModal] = React.useState(false);

  // Queries
  const { data: users, isLoading: usersLoading, error: usersError, refetch: refetchUsers } = useUsers();
  const { data: spaces, isLoading: spacesLoading, error: spacesError, refetch: refetchSpaces } = useSpaces();

  // Mutations
  const createUserMutation = useCreateUser({
    onSuccess: () => {
      setShowUserModal(false);
      userForm.reset();
    },
  });

  const createSpaceMutation = useCreateSpace({
    onSuccess: () => {
      setShowSpaceModal(false);
      spaceForm.reset();
    },
  });

  // Forms
  const userForm = useForm<CreateUserFormValues>({
    resolver: zodResolver(CreateUserSchema),
    defaultValues: { email: '', display_name: '' },
  });

  const spaceForm = useForm<CreateSpaceFormValues>({
    resolver: zodResolver(CreateSpaceSchema),
    defaultValues: { name: '', slug: '', space_type: 'general' },
  });

  const onUserSubmit = (values: CreateUserFormValues) => {
    createUserMutation.mutate(values);
  };

  const onSpaceSubmit = (values: CreateSpaceFormValues) => {
    createSpaceMutation.mutate(values);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Member Directory & Network Spaces
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage authenticated platform identities, roles, and tenant partition spaces with strict Zod client verification and RLS enforcement.
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <Button
            onClick={() => {
              userForm.reset();
              createUserMutation.reset();
              setShowUserModal(true);
            }}
            className="bg-teal-600 hover:bg-teal-700 font-medium shadow-sm"
          >
            <Plus className="h-4 w-4 mr-1.5" /> New Member
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              spaceForm.reset();
              createSpaceMutation.reset();
              setShowSpaceModal(true);
            }}
            className="border-slate-300 font-medium hover:bg-slate-100"
          >
            <Plus className="h-4 w-4 mr-1.5" /> New Space
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex space-x-2 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('users')}
          className={`flex items-center space-x-2 py-3 px-4 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'users'
              ? 'border-teal-600 text-teal-700 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Members Directory ({users ? users.length : '...'})</span>
        </button>
        <button
          onClick={() => setActiveTab('spaces')}
          className={`flex items-center space-x-2 py-3 px-4 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'spaces'
              ? 'border-teal-600 text-teal-700 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Layers className="h-4 w-4" />
          <span>Tenant Spaces ({spaces ? spaces.length : '...'})</span>
        </button>
      </div>

      {/* Tab Content: Users */}
      {activeTab === 'users' && (
        <Card>
          <CardHeader>
            <CardTitle>Platform Members</CardTitle>
            <CardDescription>All users within the selected tenant network boundary.</CardDescription>
          </CardHeader>
          <CardContent>
            <RemoteDataContainer
              isLoading={usersLoading}
              error={usersError}
              data={users}
              isEmpty={(data) => data.length === 0}
              emptyTitle="No members found"
              emptyDescription="There are currently no user identities associated with this workspace network."
              onRetry={refetchUsers}
            >
              {(data) => (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Display Name</TableHead>
                      <TableHead>Electronic Mail</TableHead>
                      <TableHead>Identity Status</TableHead>
                      <TableHead>Network ID</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.map((user) => (
                      <TableRow key={user.id}>
                        <TableCell className="font-semibold text-slate-900">{user.display_name}</TableCell>
                        <TableCell className="text-slate-600 font-mono text-xs">{user.email}</TableCell>
                        <TableCell>
                          <Badge className={user.status === 'active' ? 'bg-emerald-600 text-white font-mono text-xs capitalize' : 'bg-amber-500 text-white font-mono text-xs capitalize'}>{user.status}</Badge>
                        </TableCell>
                        <TableCell className="text-xs font-mono text-slate-400">
                          {user.network_id ? user.network_id.substring(0, 13) + '...' : 'Global Root'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </RemoteDataContainer>
          </CardContent>
        </Card>
      )}

      {/* Tab Content: Spaces */}
      {activeTab === 'spaces' && (
        <Card>
          <CardHeader>
            <CardTitle>Network Spaces</CardTitle>
            <CardDescription>Partition spaces providing collaborative group context within the platform.</CardDescription>
          </CardHeader>
          <CardContent>
            <RemoteDataContainer
              isLoading={spacesLoading}
              error={spacesError}
              data={spaces}
              isEmpty={(data) => data.length === 0}
              emptyTitle="No spaces found"
              emptyDescription="No spaces have been created in this tenant network yet."
              onRetry={refetchSpaces}
            >
              {(data) => (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Space Name</TableHead>
                      <TableHead>URL Slug</TableHead>
                      <TableHead>Type Classification</TableHead>
                      <TableHead>Network ID</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.map((space) => (
                      <TableRow key={space.id}>
                        <TableCell className="font-semibold text-slate-900">{space.name}</TableCell>
                        <TableCell className="font-mono text-xs text-teal-700">/{space.slug}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="capitalize text-xs">{space.space_type}</Badge>
                        </TableCell>
                        <TableCell className="text-xs font-mono text-slate-400">
                          {space.network_id ? space.network_id.substring(0, 13) + '...' : 'Tenant Default'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </RemoteDataContainer>
          </CardContent>
        </Card>
      )}

      {/* Modal: Create User */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="border-b border-slate-100">
              <CardTitle>Provision New Member</CardTitle>
              <CardDescription>Register a new identity directly in PostgreSQL via Fiber API.</CardDescription>
            </CardHeader>
            <form onSubmit={userForm.handleSubmit(onUserSubmit)}>
              <CardContent className="space-y-4 py-5">
                {createUserMutation.isError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{createUserMutation.error.message}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Electronic Mail Address</label>
                  <Input
                    {...userForm.register('email')}
                    placeholder="alex.miller@alumnicommons.dev"
                    disabled={createUserMutation.isPending}
                  />
                  {userForm.formState.errors.email && (
                    <p className="text-red-600 text-xs mt-1">{userForm.formState.errors.email.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Display Name</label>
                  <Input
                    {...userForm.register('display_name')}
                    placeholder="Alex Miller"
                    disabled={createUserMutation.isPending}
                  />
                  {userForm.formState.errors.display_name && (
                    <p className="text-red-600 text-xs mt-1">{userForm.formState.errors.display_name.message}</p>
                  )}
                </div>
              </CardContent>
              <div className="flex justify-end space-x-3 p-6 pt-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowUserModal(false)}
                  disabled={createUserMutation.isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createUserMutation.isPending} className="bg-teal-600 hover:bg-teal-700">
                  {createUserMutation.isPending ? 'Provisioning...' : 'Create Member'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Modal: Create Space */}
      {showSpaceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <CardHeader className="border-b border-slate-100">
              <CardTitle>Create Tenant Space</CardTitle>
              <CardDescription>Define a new partitioned space within the current network.</CardDescription>
            </CardHeader>
            <form onSubmit={spaceForm.handleSubmit(onSpaceSubmit)}>
              <CardContent className="space-y-4 py-5">
                {createSpaceMutation.isError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{createSpaceMutation.error.message}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Space Title</label>
                  <Input
                    {...spaceForm.register('name')}
                    placeholder="Architecture & System Engineering"
                    disabled={createSpaceMutation.isPending}
                  />
                  {spaceForm.formState.errors.name && (
                    <p className="text-red-600 text-xs mt-1">{spaceForm.formState.errors.name.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">URL Identifier Slug</label>
                  <Input
                    {...spaceForm.register('slug')}
                    placeholder="arch-system-eng"
                    disabled={createSpaceMutation.isPending}
                  />
                  {spaceForm.formState.errors.slug && (
                    <p className="text-red-600 text-xs mt-1">{spaceForm.formState.errors.slug.message}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Classification Type</label>
                  <select
                    {...spaceForm.register('space_type')}
                    disabled={createSpaceMutation.isPending}
                    className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    <option value="general">General Community</option>
                    <option value="announcements">Company Announcements</option>
                    <option value="engineering">Engineering Group</option>
                    <option value="leadership">Executive Leadership</option>
                  </select>
                  {spaceForm.formState.errors.space_type && (
                    <p className="text-red-600 text-xs mt-1">{spaceForm.formState.errors.space_type.message}</p>
                  )}
                </div>
              </CardContent>
              <div className="flex justify-end space-x-3 p-6 pt-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowSpaceModal(false)}
                  disabled={createSpaceMutation.isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={createSpaceMutation.isPending} className="bg-blue-600 hover:bg-blue-700 text-white">
                  {createSpaceMutation.isPending ? 'Creating...' : 'Create Space'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
