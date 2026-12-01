import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Percent } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import {
  createCoupon,
  deleteCoupon,
  listAdminCoupons,
  updateCoupon,
} from '@/services/coupon.service';
import type { Coupon } from '@/types/api';

/** Formats a coupon's discount for display. */
function formatDiscount(coupon: Coupon): string {
  return coupon.type === 'percentage' ? `${coupon.value}% off` : `$${coupon.value} off`;
}

/** Formats an ISO date as a short local date. */
function formatExpiry(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Admin coupon management: create discount codes (percentage or fixed
 * amount), toggle them active/inactive, and delete them. Usage counts
 * only grow when a student actually applies a code.
 */
export function AdminCouponsPage(): ReactElement {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed'>('percentage');
  const [value, setValue] = useState('10');
  const [expiresAt, setExpiresAt] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [deletingCoupon, setDeletingCoupon] = useState<Coupon | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const couponsQuery = useQuery({
    queryKey: ['admin', 'coupons'],
    queryFn: listAdminCoupons,
    retry: false,
  });
  const coupons = couponsQuery.data?.coupons ?? [];

  const invalidateCoupons = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createCoupon({
        code: code.trim(),
        type,
        value: Number(value),
        expiresAt: new Date(expiresAt).toISOString(),
        usageLimit: usageLimit === '' ? null : Number(usageLimit),
        active: true,
      }),
    onSuccess: async () => {
      setCode('');
      setValue('10');
      setExpiresAt('');
      setUsageLimit('');
      setActionError(null);
      await invalidateCoupons();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not create the coupon');
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (coupon: Coupon) => updateCoupon(coupon.id, { active: !coupon.active }),
    onSuccess: async () => {
      await invalidateCoupons();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not update the coupon');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (couponId: string) => deleteCoupon(couponId),
    onSuccess: async () => {
      setDeletingCoupon(null);
      await invalidateCoupons();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the coupon');
    },
  });

  const formValid =
    code.trim().length >= 3 &&
    Number(value) > 0 &&
    (type === 'fixed' || Number(value) <= 100) &&
    expiresAt !== '';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Coupons &amp; discounts</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Create discount codes — a percentage off or a fixed amount off. Validating a code never
          consumes a use; applying it does.
        </p>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (formValid) {
            createMutation.mutate();
          }
        }}
        className="space-y-3 rounded-xl border bg-card p-4 shadow-sm"
        noValidate
      >
        <h3 className="font-semibold">New coupon</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label="Code"
            placeholder="e.g. SAVE20"
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <div className="space-y-1.5">
            <label htmlFor="coupon-type" className="text-sm font-medium leading-none">
              Discount type
            </label>
            <select
              id="coupon-type"
              value={type}
              onChange={(event) =>
                setType(event.target.value as 'percentage' | 'fixed')
              }
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="percentage">Percentage off</option>
              <option value="fixed">Fixed amount off</option>
            </select>
          </div>
          <FormField
            label={type === 'percentage' ? 'Percentage (1–100)' : 'Amount off'}
            type="number"
            min="1"
            max={type === 'percentage' ? '100' : undefined}
            step="1"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <FormField
            label="Expires on"
            type="date"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
          />
          <FormField
            label="Usage limit (optional)"
            type="number"
            min="1"
            step="1"
            placeholder="Unlimited"
            value={usageLimit}
            onChange={(event) => setUsageLimit(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={!formValid || createMutation.isPending}>
          {createMutation.isPending ? 'Creating…' : 'Create coupon'}
        </Button>
      </form>

      {couponsQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading coupons">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      ) : couponsQuery.isError ? (
        <EmptyState
          icon={Percent}
          title="Could not load coupons"
          description="Something went wrong. Please try again."
          action={<Button onClick={() => void couponsQuery.refetch()}>Retry</Button>}
        />
      ) : coupons.length === 0 ? (
        <EmptyState
          icon={Percent}
          title="No coupons yet"
          description="Create your first discount code above."
        />
      ) : (
        <ul className="space-y-3">
          {coupons.map((coupon) => (
            <li
              key={coupon.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm"
            >
              <div>
                <p className="font-medium">
                  {coupon.code} <span className="text-muted-foreground">— {formatDiscount(coupon)}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Expires {formatExpiry(coupon.expiresAt)} · Used {coupon.usedCount}
                  {coupon.usageLimit === null
                    ? ' times (unlimited)'
                    : ` of ${coupon.usageLimit} uses`}
                  {' · '}
                  {coupon.active ? 'Active' : 'Inactive'}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => toggleMutation.mutate(coupon)}
                >
                  {coupon.active ? 'Deactivate' : 'Activate'}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => setDeletingCoupon(coupon)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deletingCoupon !== null}
        title="Delete this coupon?"
        description="The code stops working immediately. Uses already applied are not affected."
        confirmLabel="Delete coupon"
        destructive
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingCoupon !== null) {
            deleteMutation.mutate(deletingCoupon.id);
          }
        }}
        onCancel={() => setDeletingCoupon(null)}
      />
    </div>
  );
}
