'use client';

import * as React from 'react';
import ProtoApp from '../../../components/proto/ProtoApp';

export default function AdminDirectoryPage() {
  return <ProtoApp initialPhase="admin" initialAdminView="network-members" />;
}
