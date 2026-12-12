'use client';

import Link from 'next/link';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

/**
 * Retired (audit correction, Workstream B / BILL-38). The former one-off "Purge Springfield" tool replaced its
 * hard-coded school with the signed-in user's own school and permanently deleted every matching canteen or
 * transport bill in every term — paid bills included, with no audit record. Mistaken bills are corrected through
 * reversals, never by deleting records. The component is no longer mounted anywhere.
 */
export default function PurgeSpringfieldBillingPage() {
  return (
    <div className="p-6 max-w-xl">
      <Card>
        <CardHeader>
          <CardTitle>This tool has been retired</CardTitle>
          <CardDescription>
            Bills are no longer deleted in bulk. To correct a mistaken bill, use the reversal workflow in Accounts.
          </CardDescription>
          <div className="pt-4">
            <Button asChild><Link href="/dashboard/accounts">Go to Accounts</Link></Button>
          </div>
        </CardHeader>
      </Card>
    </div>
  );
}
