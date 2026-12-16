import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type { Locale } from '../../shared/types';
import {
  Alert,
  Button,
  DataTable,
  DatePicker,
  Dialog,
  Drawer,
  DropdownMenu,
  EmptyState,
  Field,
  Input,
  Select,
  Tabs,
  Textarea,
  useToast,
  type DataColumn,
} from '../../components/ui';

interface AdminPanelsProps {
  locale: Locale;
}

const BOOKING_STATUS_OPTIONS = [
  { value: 'pending_confirmation', label: 'Pending Confirmation' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'checked_in', label: 'Checked In' },
  { value: 'checked_out', label: 'Checked Out' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No Show' },
];

export function AdminBookingsPanel({ locale }: AdminPanelsProps) {
  const { notify } = useToast();
  const [bookings, setBookings] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBooking, setSelectedBooking] = useState<any | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [refundOpen, setRefundOpen] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [bRes, rRes] = await Promise.all([
        authFetch(`/api/v1/admin/bookings?status=${statusFilter}`),
        authFetch('/api/v1/admin/rooms'),
      ]);
      const [bData, rData] = await Promise.all([bRes.json(), rRes.json()]);
      if (!bRes.ok) throw new Error(bData.error || 'Failed to load bookings');
      setBookings(bData.bookings || []);
      setRooms(rData.rooms || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [statusFilter]);

  const updateBooking = async (id: number, payload: Record<string, unknown>, successMsg?: string) => {
    const res = await authFetch(`/api/v1/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      notify({ tone: 'error', title: 'Update Failed', description: data.error || 'Unable to update booking' });
      return false;
    }
    if (successMsg) {
      notify({ tone: 'success', title: successMsg });
    }
    await load();
    return true;
  };

  const handleSaveNotes = async () => {
    if (!selectedBooking) return;
    setSaving(true);
    try {
      const ok = await updateBooking(
        selectedBooking.id,
        { internalNotes: notesDraft || null },
        'Reservation notes saved',
      );
      if (ok) {
        setSelectedBooking((prev: any) => (prev ? { ...prev, internalNotes: notesDraft } : null));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/admin/bookings/${selectedBooking.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(refundAmount),
          reason: refundReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Refund failed');
      notify({
        tone: 'success',
        title: 'Refund Recorded',
        description: `${refundAmount} ${selectedBooking.currency} logged against ${selectedBooking.bookingReference}.`,
      });
      setRefundOpen(false);
      setRefundAmount('');
      setRefundReason('');
      setSelectedBooking(null);
      await load();
    } catch (err: any) {
      notify({ tone: 'error', title: 'Refund Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    const res = await authFetch(`/api/v1/admin/bookings?status=${statusFilter}&format=csv`);
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'new-midtown-bookings.csv';
    a.click();
    URL.revokeObjectURL(url);
    notify({ tone: 'info', title: 'CSV Exported', description: 'new-midtown-bookings.csv downloaded.' });
  };

  const filtered = bookings.filter((b) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      b.bookingReference.toLowerCase().includes(q) ||
      b.guest?.fullName?.toLowerCase().includes(q) ||
      b.guest?.email?.toLowerCase().includes(q)
    );
  });

  const columns: DataColumn<any>[] = [
    {
      key: 'reference',
      header: locale === 'ar' ? 'المرجع' : 'Reference',
      sortValue: (b) => b.bookingReference,
      render: (b) => (
        <button
          type="button"
          onClick={() => {
            setSelectedBooking(b);
            setNotesDraft(b.internalNotes || '');
          }}
          className="font-mono-tabular font-semibold text-[#8F6235] hover:underline dark:text-[#C89B68]"
        >
          {b.bookingReference}
        </button>
      ),
    },
    {
      key: 'guest',
      header: locale === 'ar' ? 'النزيل' : 'Guest',
      sortValue: (b) => b.guest?.fullName || '',
      render: (b) => (
        <div>
          <p className="font-medium text-stone-900 dark:text-stone-100">{b.guest?.fullName}</p>
          <p className="text-stone-500">{b.guest?.email}</p>
        </div>
      ),
    },
    {
      key: 'dates',
      header: locale === 'ar' ? 'التواريخ' : 'Stay Dates',
      sortValue: (b) => b.checkInDate,
      render: (b) => (
        <span className="font-mono-tabular whitespace-nowrap">
          {b.checkInDate} → {b.checkOutDate} ({b.nights}n)
        </span>
      ),
    },
    {
      key: 'unit',
      header: locale === 'ar' ? 'الغرفة والوحدة' : 'Room & Unit',
      render: (b) => {
        const firstAlloc = b.allocatedRooms?.[0];
        const matchingUnits = rooms.filter((rm) => !firstAlloc || rm.roomTypeId === firstAlloc.roomTypeId);
        return (
          <div className="min-w-[11rem] space-y-1">
            <p className="font-medium text-stone-800 dark:text-stone-200">
              {firstAlloc ? (locale === 'ar' ? firstAlloc.roomTypeNameAr : firstAlloc.roomTypeNameEn) : '—'}
            </p>
            {firstAlloc && (
              <Select
                size="sm"
                ariaLabel={`Assign unit for ${b.bookingReference}`}
                value={firstAlloc.assignedRoomId ? String(firstAlloc.assignedRoomId) : ''}
                onChange={(val) =>
                  void updateBooking(
                    b.id,
                    {
                      bookingRoomId: firstAlloc.id,
                      assignedRoomId: val ? Number(val) : null,
                    },
                    'Room unit updated',
                  )
                }
                options={[
                  { value: '', label: locale === 'ar' ? 'غير محدد' : 'Unassigned' },
                  ...matchingUnits.map((u) => ({
                    value: String(u.id),
                    label: `#${u.roomNumber} · ${u.housekeepingStatus}`,
                  })),
                ]}
              />
            )}
          </div>
        );
      },
    },
    {
      key: 'total',
      header: locale === 'ar' ? 'الإجمالي' : 'Total',
      align: 'end',
      sortValue: (b) => Number(b.totalAmount || 0),
      render: (b) => (
        <span className="font-mono-tabular whitespace-nowrap">
          {b.totalAmount ? `${b.totalAmount} ${b.currency}` : 'Pending Rate'}
        </span>
      ),
    },
    {
      key: 'status',
      header: locale === 'ar' ? 'الحالة' : 'Status',
      sortValue: (b) => b.status,
      render: (b) => (
        <span className="whitespace-nowrap font-medium capitalize text-[#8F6235] dark:text-[#C89B68]">
          {b.status.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: locale === 'ar' ? 'إجراءات' : 'Actions',
      align: 'end',
      render: (b) => (
        <DropdownMenu
          align="end"
          ariaLabel={`Actions for ${b.bookingReference}`}
          trigger={
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800">
              <MoreHorizontal className="h-4 w-4" />
            </span>
          }
          items={[
            {
              id: 'details',
              label: locale === 'ar' ? 'التفاصيل والملاحظات' : 'View Details & Notes',
              icon: <Eye className="h-3.5 w-3.5" />,
              onSelect: () => {
                setSelectedBooking(b);
                setNotesDraft(b.internalNotes || '');
              },
            },
            { type: 'separator', id: 'sep-status' },
            {
              id: 'confirm',
              label: 'Mark Confirmed',
              icon: <CheckCircle2 className="h-3.5 w-3.5" />,
              disabled: b.status === 'confirmed',
              onSelect: () => void updateBooking(b.id, { status: 'confirmed' }, 'Booking confirmed'),
            },
            {
              id: 'checkin',
              label: 'Check In Guest',
              disabled: b.status === 'checked_in',
              onSelect: () => void updateBooking(b.id, { status: 'checked_in' }, 'Guest checked in'),
            },
            {
              id: 'checkout',
              label: 'Check Out Guest',
              disabled: b.status === 'checked_out',
              onSelect: () => void updateBooking(b.id, { status: 'checked_out' }, 'Guest checked out'),
            },
            { type: 'separator', id: 'sep-finance' },
            {
              id: 'refund',
              label: 'Record Refund',
              icon: <RotateCcw className="h-3.5 w-3.5" />,
              onSelect: () => {
                setSelectedBooking(b);
                setRefundAmount(b.totalAmount ? String(b.totalAmount) : '');
                setRefundOpen(true);
              },
            },
            {
              id: 'cancel',
              label: 'Cancel Reservation',
              icon: <XCircle className="h-3.5 w-3.5" />,
              danger: true,
              disabled: b.status === 'cancelled',
              onSelect: () => void updateBooking(b.id, { status: 'cancelled' }, 'Booking cancelled'),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-64">
            <Input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={locale === 'ar' ? 'بحث بالمرجع أو الاسم...' : 'Search reference or guest...'}
              className="h-10 bg-white dark:bg-[#1C1917]"
            />
          </div>
          <div className="w-52">
            <Select
              ariaLabel="Filter bookings by status"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: locale === 'ar' ? 'كل الحالات' : 'All Statuses' },
                ...BOOKING_STATUS_OPTIONS,
              ]}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{locale === 'ar' ? 'تحديث' : 'Refresh'}</span>
          </Button>
          <Button size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>
        </div>
      </div>

      {error && (
        <Alert tone="error" title="Could not load reservations">
          {error}
        </Alert>
      )}

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(b) => b.id}
        loading={loading}
        pageSize={10}
        emptyTitle={locale === 'ar' ? 'لا توجد حجوزات مطابقة' : 'No reservations match'}
        emptyDescription={
          locale === 'ar'
            ? 'جرّب تغيير الفلتر أو البحث عن مرجع آخر.'
            : 'Adjust the search query or status filter to inspect other bookings.'
        }
      />

      {/* Booking Details & Notes Drawer */}
      <Drawer
        open={Boolean(selectedBooking) && !refundOpen}
        onClose={() => setSelectedBooking(null)}
        title={selectedBooking ? `Reservation ${selectedBooking.bookingReference}` : ''}
      >
        {selectedBooking && (
          <div className="space-y-6 text-xs">
            <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
              <p className="font-semibold text-stone-900 dark:text-stone-100">
                {selectedBooking.guest?.fullName}
              </p>
              <p className="text-stone-500">{selectedBooking.guest?.email}</p>
              <p className="font-mono-tabular mt-1 text-stone-600 dark:text-stone-400">
                {selectedBooking.guest?.phone}
              </p>
              <div className="mt-3 flex flex-wrap gap-3 border-t border-stone-100 pt-3 font-mono-tabular dark:border-stone-800">
                <span>In: {selectedBooking.checkInDate}</span>
                <span>·</span>
                <span>Out: {selectedBooking.checkOutDate}</span>
                <span>·</span>
                <span>{selectedBooking.nights} nights</span>
              </div>
              {selectedBooking.specialRequests && (
                <p className="mt-3 rounded-lg bg-[#FAF8F5] p-2.5 text-stone-600 dark:bg-[#12100E] dark:text-stone-400">
                  <strong>Guest Request:</strong> {selectedBooking.specialRequests}
                </p>
              )}
            </div>

            <Field label="Reservation Status">
              <Select
                value={selectedBooking.status}
                onChange={async (nextStatus) => {
                  const ok = await updateBooking(
                    selectedBooking.id,
                    { status: nextStatus },
                    `Status changed to ${nextStatus.replace(/_/g, ' ')}`,
                  );
                  if (ok) {
                    setSelectedBooking((prev: any) => (prev ? { ...prev, status: nextStatus } : null));
                  }
                }}
                options={BOOKING_STATUS_OPTIONS}
              />
            </Field>

            <div className="space-y-3">
              <Field label="Internal Front Desk Notes">
                <Textarea
                  rows={4}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="VIP arrival notes, airport pickup request, room preference..."
                />
              </Field>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={handleSaveNotes} loading={saving}>
                  Save Internal Notes
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRefundAmount(selectedBooking.totalAmount ? String(selectedBooking.totalAmount) : '');
                    setRefundOpen(true);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Record Refund</span>
                </Button>
              </div>
            </div>

            {selectedBooking.history?.length > 0 && (
              <div className="space-y-2 border-t border-stone-200 pt-4 dark:border-stone-800">
                <p className="font-semibold text-stone-900 dark:text-stone-100">Status History</p>
                <div className="space-y-2">
                  {selectedBooking.history.map((h: any) => (
                    <div
                      key={h.id}
                      className="rounded-lg border border-stone-200 bg-white p-2.5 dark:border-stone-800 dark:bg-[#1C1917]"
                    >
                      <p className="font-medium capitalize">
                        {h.fromStatus ? `${h.fromStatus.replace(/_/g, ' ')} → ` : ''}
                        {h.toStatus.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {h.reason} · {new Date(h.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Refund Dialog */}
      <Dialog
        open={refundOpen && Boolean(selectedBooking)}
        onClose={() => setRefundOpen(false)}
        title={selectedBooking ? `Record Refund · ${selectedBooking.bookingReference}` : 'Record Refund'}
        description="Logs a manual or gateway refund entry against this reservation in PostgreSQL."
        size="sm"
      >
        <form onSubmit={handleRefundSubmit} className="space-y-4">
          <Field label={`Refund Amount (${selectedBooking?.currency || 'USD'})`}>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          </Field>
          <Field label="Reason">
            <Textarea
              rows={3}
              required
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Cancellation within policy, room adjustment..."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setRefundOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Confirm Refund
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export function AdminRoomsPanel({ locale }: AdminPanelsProps) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState('categories');
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingType, setEditingType] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [newUnit, setNewUnit] = useState({ roomTypeId: 0, roomNumber: '', floor: '4th Floor' });

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/rooms');
      const data = await res.json();
      if (res.ok) {
        setRoomTypes(data.roomTypes || []);
        setRooms(data.rooms || []);
        if (data.roomTypes?.[0] && newUnit.roomTypeId === 0) {
          setNewUnit((u) => ({ ...u, roomTypeId: data.roomTypes[0].id }));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveRoomType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingType) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/admin/room-types/${editingType.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nameEn: editingType.nameEn,
          nameAr: editingType.nameAr,
          shortDescEn: editingType.shortDescEn,
          shortDescAr: editingType.shortDescAr,
          areaSqm: Number(editingType.areaSqm),
          maxGuests: Number(editingType.maxGuests),
          bedConfigEn: editingType.bedConfigEn,
          bedConfigAr: editingType.bedConfigAr,
          baseRate:
            editingType.baseRate !== '' && editingType.baseRate !== null
              ? Number(editingType.baseRate)
              : null,
          weekendRate:
            editingType.weekendRate !== '' && editingType.weekendRate !== null
              ? Number(editingType.weekendRate)
              : null,
          isFeatured: Boolean(editingType.isFeatured),
          isActive: Boolean(editingType.isActive),
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to update room category');
      }
      notify({ tone: 'success', title: 'Room Category Updated', description: editingType.nameEn });
      setEditingType(null);
      await load();
    } catch (err: any) {
      notify({ tone: 'error', title: 'Save Failed', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const addPhysicalRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnit.roomTypeId || !newUnit.roomNumber.trim()) return;
    const res = await authFetch('/api/v1/admin/rooms', {
      method: 'POST',
      body: JSON.stringify(newUnit),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Unit Added', description: `Room #${newUnit.roomNumber}` });
      setNewUnit((u) => ({ ...u, roomNumber: '' }));
      await load();
    } else {
      const d = await res.json();
      notify({ tone: 'error', title: 'Failed to Add Unit', description: d.error });
    }
  };

  const updateHousekeeping = async (id: number, housekeepingStatus: string, status?: string) => {
    const res = await authFetch(`/api/v1/admin/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ housekeepingStatus, ...(status ? { status } : {}) }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Room Readiness Updated' });
      await load();
    }
  };

  const categoryColumns: DataColumn<any>[] = [
    {
      key: 'name',
      header: locale === 'ar' ? 'فئة الغرفة' : 'Room Category',
      sortValue: (rt) => rt.nameEn,
      render: (rt) => (
        <div>
          <p className="font-medium text-stone-900 dark:text-stone-100">{rt.nameEn}</p>
          <p className="text-stone-500">{rt.nameAr}</p>
        </div>
      ),
    },
    {
      key: 'area',
      header: locale === 'ar' ? 'المساحة' : 'Area',
      align: 'end',
      sortValue: (rt) => rt.areaSqm,
      render: (rt) => <span className="font-mono-tabular">{rt.areaSqm} m²</span>,
    },
    {
      key: 'guests',
      header: locale === 'ar' ? 'الحد الأقصى' : 'Max Guests',
      align: 'end',
      sortValue: (rt) => rt.maxGuests,
      render: (rt) => <span className="font-mono-tabular">{rt.maxGuests}</span>,
    },
    {
      key: 'baseRate',
      header: locale === 'ar' ? 'السعر الأساسي' : 'Base Rate',
      align: 'end',
      sortValue: (rt) => Number(rt.baseRate || 0),
      render: (rt) => (
        <span className="font-mono-tabular">
          {rt.baseRate ? `${rt.baseRate} ${rt.currency}` : 'Unconfigured'}
        </span>
      ),
    },
    {
      key: 'weekendRate',
      header: locale === 'ar' ? 'نهاية الأسبوع' : 'Weekend Rate',
      align: 'end',
      render: (rt) => (
        <span className="font-mono-tabular text-stone-500">
          {rt.weekendRate ? `${rt.weekendRate} ${rt.currency}` : '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: locale === 'ar' ? 'الظهور' : 'Visibility',
      render: (rt) => (
        <span className={rt.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-stone-500'}>
          {rt.isActive ? 'Active' : 'Hidden'}
        </span>
      ),
    },
    {
      key: 'edit',
      header: '',
      align: 'end',
      render: (rt) => (
        <Button variant="outline" size="sm" onClick={() => setEditingType({ ...rt })}>
          <Edit3 className="h-3.5 w-3.5" />
          <span>Configure</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Tabs
        activeId={subTab}
        onChange={setSubTab}
        items={[
          {
            id: 'categories',
            label: locale === 'ar' ? 'فئات الغرف والأسعار' : 'Room Categories',
            badge: roomTypes.length,
          },
          {
            id: 'units',
            label: locale === 'ar' ? 'الوحدات والتدبير المنزلي' : 'Physical Units & Housekeeping',
            badge: rooms.length,
          },
        ]}
      />

      {subTab === 'categories' && (
        <DataTable
          data={roomTypes}
          columns={categoryColumns}
          rowKey={(rt) => rt.id}
          loading={loading}
          pageSize={12}
          emptyTitle="No room categories found"
          emptyDescription="Room categories are seeded from verified property specifications."
        />
      )}

      {subTab === 'units' && (
        <div className="space-y-6">
          <form
            onSubmit={addPhysicalRoom}
            className="flex flex-wrap items-end gap-3 rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <div className="w-64">
              <Field label="Room Category">
                <Select
                  size="sm"
                  value={String(newUnit.roomTypeId)}
                  onChange={(val) => setNewUnit({ ...newUnit, roomTypeId: Number(val) })}
                  options={roomTypes.map((rt) => ({ value: String(rt.id), label: rt.nameEn }))}
                />
              </Field>
            </div>
            <div className="w-32">
              <Field label="Unit #">
                <Input
                  type="text"
                  placeholder="409"
                  required
                  value={newUnit.roomNumber}
                  onChange={(e) => setNewUnit({ ...newUnit, roomNumber: e.target.value })}
                  className="h-9 text-xs"
                />
              </Field>
            </div>
            <div className="w-36">
              <Field label="Floor">
                <Input
                  type="text"
                  value={newUnit.floor}
                  onChange={(e) => setNewUnit({ ...newUnit, floor: e.target.value })}
                  className="h-9 text-xs"
                />
              </Field>
            </div>
            <Button type="submit" size="sm">
              <Plus className="h-3.5 w-3.5" />
              <span>Add Physical Unit</span>
            </Button>
          </form>

          {rooms.length === 0 ? (
            <EmptyState
              title="No physical units defined"
              description="Add physical room numbers above to track housekeeping readiness and unit allocations."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {rooms.map((rm) => {
                const rt = roomTypes.find((t) => t.id === rm.roomTypeId);
                return (
                  <div
                    key={rm.id}
                    className="rounded-xl border border-stone-200 bg-white p-4 text-xs dark:border-stone-800 dark:bg-[#1C1917]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-sm font-bold">#{rm.roomNumber}</span>
                      <span className="text-stone-500">{rm.floor}</span>
                    </div>
                    <p className="mt-1 truncate text-stone-600 dark:text-stone-400">{rt?.nameEn}</p>
                    <div className="mt-3 space-y-2">
                      <Select
                        size="sm"
                        ariaLabel={`Housekeeping status for room ${rm.roomNumber}`}
                        value={rm.housekeepingStatus}
                        onChange={(val) => void updateHousekeeping(rm.id, val)}
                        options={[
                          { value: 'clean', label: 'Clean' },
                          { value: 'dirty', label: 'Dirty' },
                          { value: 'inspecting', label: 'Inspecting' },
                          { value: 'maintenance', label: 'Maintenance' },
                        ]}
                      />
                      <Select
                        size="sm"
                        ariaLabel={`Operational status for room ${rm.roomNumber}`}
                        value={rm.status}
                        onChange={(val) => void updateHousekeeping(rm.id, rm.housekeepingStatus, val)}
                        options={[
                          { value: 'available', label: 'Available' },
                          { value: 'occupied', label: 'Occupied' },
                          { value: 'out_of_service', label: 'Out of Service' },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Dialog
        open={Boolean(editingType)}
        onClose={() => setEditingType(null)}
        title={editingType ? `Configure · ${editingType.nameEn}` : ''}
        description="Changes save directly to PostgreSQL and immediately reflect on the public website."
        size="lg"
      >
        {editingType && (
          <form onSubmit={saveRoomType} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Name (EN)">
                <Input
                  type="text"
                  required
                  value={editingType.nameEn}
                  onChange={(e) => setEditingType({ ...editingType, nameEn: e.target.value })}
                />
              </Field>
              <Field label="Name (AR)">
                <Input
                  type="text"
                  dir="rtl"
                  required
                  value={editingType.nameAr}
                  onChange={(e) => setEditingType({ ...editingType, nameAr: e.target.value })}
                />
              </Field>
              <Field label="Area (m²)">
                <Input
                  type="number"
                  required
                  value={editingType.areaSqm}
                  onChange={(e) => setEditingType({ ...editingType, areaSqm: e.target.value })}
                />
              </Field>
              <Field label="Max Guests">
                <Input
                  type="number"
                  required
                  min={1}
                  value={editingType.maxGuests}
                  onChange={(e) => setEditingType({ ...editingType, maxGuests: e.target.value })}
                />
              </Field>
              <Field label={`Base Nightly Rate (${editingType.currency})`}>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Unconfigured"
                  value={editingType.baseRate ?? ''}
                  onChange={(e) => setEditingType({ ...editingType, baseRate: e.target.value })}
                />
              </Field>
              <Field label={`Weekend Rate (${editingType.currency})`}>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Optional"
                  value={editingType.weekendRate ?? ''}
                  onChange={(e) => setEditingType({ ...editingType, weekendRate: e.target.value })}
                />
              </Field>
              <Field label="Bed Config (EN)">
                <Input
                  type="text"
                  value={editingType.bedConfigEn}
                  onChange={(e) => setEditingType({ ...editingType, bedConfigEn: e.target.value })}
                />
              </Field>
              <Field label="Bed Config (AR)">
                <Input
                  type="text"
                  dir="rtl"
                  value={editingType.bedConfigAr}
                  onChange={(e) => setEditingType({ ...editingType, bedConfigAr: e.target.value })}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingType.isActive}
                  onChange={(e) => setEditingType({ ...editingType, isActive: e.target.checked })}
                />
                <span>Active on Public Website</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingType.isFeatured}
                  onChange={(e) => setEditingType({ ...editingType, isFeatured: e.target.checked })}
                />
                <span>Featured on Homepage</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
              <Button variant="outline" size="sm" onClick={() => setEditingType(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={saving}>
                Save Room Category
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

export function AdminRatesPanel({ locale }: AdminPanelsProps) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState('daily');
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [rates, setRates] = useState<any[]>([]);
  const [rules, setRules] = useState<any[]>([]);
  const [promos, setPromos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const today = new Date().toISOString().slice(0, 10);
  const [bulkForm, setBulkForm] = useState({
    roomTypeId: 0,
    startDate: today,
    endDate: today,
    nightlyRate: '',
    minStayNights: '1',
    closedToArrival: false,
    isClosed: false,
  });

  const [ruleForm, setRuleForm] = useState({
    nameEn: '',
    nameAr: '',
    ruleType: 'seasonal',
    startDate: today,
    endDate: today,
    adjustmentType: 'percent',
    adjustmentValue: '15',
  });

  const [promoForm, setPromoForm] = useState({
    code: '',
    nameEn: '',
    nameAr: '',
    discountType: 'percent',
    discountValue: '10',
    validFrom: '',
    validTo: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const [roomsRes, ratesRes] = await Promise.all([
        authFetch('/api/v1/admin/rooms'),
        authFetch('/api/v1/admin/rates'),
      ]);
      const [rData, rateData] = await Promise.all([roomsRes.json(), ratesRes.json()]);
      setRoomTypes(rData.roomTypes || []);
      setRates(rateData.roomRates || []);
      setRules(rateData.pricingRules || []);
      setPromos(rateData.promotions || []);
      if (rData.roomTypes?.[0] && bulkForm.roomTypeId === 0) {
        setBulkForm((f) => ({ ...f, roomTypeId: rData.roomTypes[0].id }));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const submitBulkRates = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/admin/rates/bulk', {
      method: 'POST',
      body: JSON.stringify({
        roomTypeId: bulkForm.roomTypeId,
        startDate: bulkForm.startDate,
        endDate: bulkForm.endDate,
        nightlyRate: bulkForm.nightlyRate ? Number(bulkForm.nightlyRate) : null,
        minStayNights: bulkForm.minStayNights ? Number(bulkForm.minStayNights) : null,
        closedToArrival: bulkForm.closedToArrival,
        isClosed: bulkForm.isClosed,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      notify({
        tone: 'success',
        title: 'Daily Rates Updated',
        description: `Applied changes across ${d.updatedDates} date(s).`,
      });
      await load();
    } else {
      notify({ tone: 'error', title: 'Rate Update Failed', description: d.error });
    }
  };

  const submitRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/admin/pricing-rules', {
      method: 'POST',
      body: JSON.stringify({
        nameEn: ruleForm.nameEn,
        nameAr: ruleForm.nameAr,
        ruleType: ruleForm.ruleType,
        startDate: ruleForm.startDate || null,
        endDate: ruleForm.endDate || null,
        adjustmentType: ruleForm.adjustmentType,
        adjustmentValue: Number(ruleForm.adjustmentValue),
      }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Pricing Rule Created' });
      setRuleForm((f) => ({ ...f, nameEn: '', nameAr: '' }));
      await load();
    } else {
      const d = await res.json();
      notify({ tone: 'error', title: 'Failed', description: d.error });
    }
  };

  const submitPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/v1/admin/promotions', {
      method: 'POST',
      body: JSON.stringify({
        code: promoForm.code,
        nameEn: promoForm.nameEn,
        nameAr: promoForm.nameAr,
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue),
        validFrom: promoForm.validFrom || null,
        validTo: promoForm.validTo || null,
      }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Promotion Created', description: promoForm.code.toUpperCase() });
      setPromoForm({
        code: '',
        nameEn: '',
        nameAr: '',
        discountType: 'percent',
        discountValue: '10',
        validFrom: '',
        validTo: '',
      });
      await load();
    } else {
      const d = await res.json();
      notify({ tone: 'error', title: 'Failed', description: d.error });
    }
  };

  const rateColumns: DataColumn<any>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.rateDate,
      render: (r) => <span className="whitespace-nowrap font-mono-tabular">{r.rateDate}</span>,
    },
    {
      key: 'roomType',
      header: 'Room Category',
      render: (r) => roomTypes.find((t) => t.id === r.roomTypeId)?.nameEn || '—',
    },
    {
      key: 'rate',
      header: 'Nightly Rate',
      align: 'end',
      sortValue: (r) => Number(r.nightlyRate || 0),
      render: (r) => <span className="whitespace-nowrap font-mono-tabular">{r.nightlyRate ?? '—'}</span>,
    },
    {
      key: 'minStay',
      header: 'Min Stay',
      align: 'end',
      render: (r) => <span className="whitespace-nowrap font-mono-tabular">{r.minStayNights ?? 1}n</span>,
    },
    {
      key: 'restrictions',
      header: 'Restrictions',
      render: (r) => (
        <span className={r.isClosed ? 'text-red-700 dark:text-red-400' : 'text-stone-600 dark:text-stone-400'}>
          {r.isClosed ? 'Stop Sell' : r.closedToArrival ? 'Closed to Arrival' : 'Open'}
        </span>
      ),
    },
  ];

  const promoColumns: DataColumn<any>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (p) => <span className="font-mono-tabular font-semibold">{p.code}</span>,
    },
    {
      key: 'name',
      header: 'Title',
      render: (p) => p.nameEn,
    },
    {
      key: 'discount',
      header: 'Discount',
      align: 'end',
      render: (p) => (
        <span className="whitespace-nowrap font-mono-tabular">
          {p.discountValue}
          {p.discountType === 'percent' ? '%' : ' fixed'}
        </span>
      ),
    },
    {
      key: 'validity',
      header: 'Window',
      render: (p) => (
        <span className="font-mono-tabular text-stone-500">
          {p.validFrom || 'Open'} → {p.validTo || 'Open'}
        </span>
      ),
    },
  ];

  const ruleColumns: DataColumn<any>[] = [
    { key: 'name', header: 'Rule', render: (r) => r.nameEn },
    { key: 'type', header: 'Type', render: (r) => r.ruleType.replace(/_/g, ' ') },
    {
      key: 'adj',
      header: 'Adjustment',
      align: 'end',
      render: (r) => (
        <span className="whitespace-nowrap font-mono-tabular">
          {Number(r.adjustmentValue) >= 0 ? `+${r.adjustmentValue}` : r.adjustmentValue}
          {r.adjustmentType === 'percent' ? '%' : ' fixed'}
        </span>
      ),
    },
    {
      key: 'dates',
      header: 'Window',
      render: (r) => (
        <span className="font-mono-tabular text-stone-500">
          {r.startDate || 'Always'} → {r.endDate || 'Always'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Tabs
        activeId={subTab}
        onChange={setSubTab}
        items={[
          { id: 'daily', label: locale === 'ar' ? 'الأسعار اليومية' : 'Daily Rate Calendar', badge: rates.length },
          { id: 'rules', label: locale === 'ar' ? 'قواعد التسعير' : 'Pricing Rules', badge: rules.length },
          { id: 'promos', label: locale === 'ar' ? 'أكواد الخصم' : 'Promo Codes', badge: promos.length },
        ]}
      />

      {subTab === 'daily' && (
        <div className="space-y-6">
          <form
            onSubmit={submitBulkRates}
            className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <h2 className="font-display text-xl font-semibold">
              {locale === 'ar' ? 'تحديث الأسعار اليومية والقيود' : 'Daily Rate & Restriction Manager'}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <Field label="Room Type">
                <Select
                  value={String(bulkForm.roomTypeId)}
                  onChange={(val) => setBulkForm({ ...bulkForm, roomTypeId: Number(val) })}
                  options={roomTypes.map((rt) => ({ value: String(rt.id), label: rt.nameEn }))}
                />
              </Field>
              <Field label="Start Date">
                <DatePicker
                  value={bulkForm.startDate}
                  rangeStart={bulkForm.startDate}
                  rangeEnd={bulkForm.endDate}
                  locale={locale}
                  onChange={(d) =>
                    setBulkForm((f) => ({
                      ...f,
                      startDate: d,
                      endDate: f.endDate < d ? d : f.endDate,
                    }))
                  }
                />
              </Field>
              <Field label="End Date">
                <DatePicker
                  value={bulkForm.endDate}
                  minDate={bulkForm.startDate}
                  rangeStart={bulkForm.startDate}
                  rangeEnd={bulkForm.endDate}
                  locale={locale}
                  onChange={(d) => setBulkForm({ ...bulkForm, endDate: d })}
                />
              </Field>
              <Field label="Nightly Rate">
                <Input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 65.00"
                  value={bulkForm.nightlyRate}
                  onChange={(e) => setBulkForm({ ...bulkForm, nightlyRate: e.target.value })}
                />
              </Field>
              <Field label="Min Stay (nights)">
                <Input
                  type="number"
                  min={1}
                  value={bulkForm.minStayNights}
                  onChange={(e) => setBulkForm({ ...bulkForm, minStayNights: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs">
              <div className="flex flex-wrap items-center gap-6">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={bulkForm.closedToArrival}
                    onChange={(e) => setBulkForm({ ...bulkForm, closedToArrival: e.target.checked })}
                  />
                  <span>Closed to Arrival (CTA)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={bulkForm.isClosed}
                    onChange={(e) => setBulkForm({ ...bulkForm, isClosed: e.target.checked })}
                  />
                  <span>Stop Sell (Closed)</span>
                </label>
              </div>
              <Button type="submit" size="sm">
                Apply Date Range Rates
              </Button>
            </div>
          </form>

          <DataTable
            data={rates}
            columns={rateColumns}
            rowKey={(r) => r.id}
            loading={loading}
            pageSize={10}
            emptyTitle="No daily rate overrides configured"
            emptyDescription="Use the date range manager above to configure per-night rates or stop-sell restrictions."
          />
        </div>
      )}

      {subTab === 'rules' && (
        <div className="space-y-6">
          <form
            onSubmit={submitRule}
            className="grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-white p-6 sm:grid-cols-3 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <Field label="Rule Name (EN)">
              <Input
                type="text"
                required
                placeholder="Winter High Season"
                value={ruleForm.nameEn}
                onChange={(e) => setRuleForm({ ...ruleForm, nameEn: e.target.value })}
              />
            </Field>
            <Field label="Rule Name (AR)">
              <Input
                type="text"
                dir="rtl"
                required
                placeholder="الموسم الشتوي"
                value={ruleForm.nameAr}
                onChange={(e) => setRuleForm({ ...ruleForm, nameAr: e.target.value })}
              />
            </Field>
            <Field label="Rule Type">
              <Select
                value={ruleForm.ruleType}
                onChange={(val) => setRuleForm({ ...ruleForm, ruleType: val })}
                options={[
                  { value: 'seasonal', label: 'Seasonal' },
                  { value: 'weekend', label: 'Weekend' },
                  { value: 'length_of_stay', label: 'Length of Stay' },
                ]}
              />
            </Field>
            <Field label="Adjustment Type">
              <Select
                value={ruleForm.adjustmentType}
                onChange={(val) => setRuleForm({ ...ruleForm, adjustmentType: val })}
                options={[
                  { value: 'percent', label: 'Percentage (%)' },
                  { value: 'fixed', label: 'Fixed Amount' },
                ]}
              />
            </Field>
            <Field label="Adjustment Value">
              <Input
                type="number"
                step="0.01"
                required
                value={ruleForm.adjustmentValue}
                onChange={(e) => setRuleForm({ ...ruleForm, adjustmentValue: e.target.value })}
              />
            </Field>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Create Pricing Rule
              </Button>
            </div>
          </form>

          <DataTable
            data={rules}
            columns={ruleColumns}
            rowKey={(r) => r.id}
            loading={loading}
            pageSize={10}
            emptyTitle="No dynamic pricing rules yet"
            emptyDescription="Add seasonal or weekend rules to automatically adjust nightly rates."
          />
        </div>
      )}

      {subTab === 'promos' && (
        <div className="space-y-6">
          <form
            onSubmit={submitPromo}
            className="grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-white p-6 sm:grid-cols-3 dark:border-stone-800 dark:bg-[#1C1917]"
          >
            <Field label="Promo Code">
              <Input
                type="text"
                required
                placeholder="CAIRO10"
                value={promoForm.code}
                onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })}
              />
            </Field>
            <Field label="Discount Type">
              <Select
                value={promoForm.discountType}
                onChange={(val) => setPromoForm({ ...promoForm, discountType: val })}
                options={[
                  { value: 'percent', label: 'Percentage (%)' },
                  { value: 'fixed', label: 'Fixed Amount' },
                ]}
              />
            </Field>
            <Field label="Discount Value">
              <Input
                type="number"
                required
                min={1}
                value={promoForm.discountValue}
                onChange={(e) => setPromoForm({ ...promoForm, discountValue: e.target.value })}
              />
            </Field>
            <Field label="Title (EN)">
              <Input
                type="text"
                required
                placeholder="Direct Booking Offer"
                value={promoForm.nameEn}
                onChange={(e) => setPromoForm({ ...promoForm, nameEn: e.target.value })}
              />
            </Field>
            <Field label="Title (AR)">
              <Input
                type="text"
                dir="rtl"
                required
                placeholder="عرض الحجز المباشر"
                value={promoForm.nameAr}
                onChange={(e) => setPromoForm({ ...promoForm, nameAr: e.target.value })}
              />
            </Field>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Create Promo Code
              </Button>
            </div>
          </form>

          <DataTable
            data={promos}
            columns={promoColumns}
            rowKey={(p) => p.id}
            loading={loading}
            pageSize={10}
            emptyTitle="No promotion codes created"
            emptyDescription="Create a promotion code above to offer direct-booking discounts."
          />
        </div>
      )}
    </div>
  );
}

export function AdminGuestsPanel() {
  const { notify } = useToast();
  const [guests, setGuests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editingGuest, setEditingGuest] = useState<any | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/guests');
      const data = await res.json();
      if (res.ok) setGuests(data.guests || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveGuestNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGuest) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/admin/guests/${editingGuest.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ internalNotes: notesDraft || null }),
      });
      if (res.ok) {
        notify({ tone: 'success', title: 'Guest Profile Updated' });
        setEditingGuest(null);
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const filtered = guests.filter((g) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      g.fullName.toLowerCase().includes(q) ||
      g.email.toLowerCase().includes(q) ||
      (g.phone || '').toLowerCase().includes(q)
    );
  });

  const columns: DataColumn<any>[] = [
    {
      key: 'name',
      header: 'Guest',
      sortValue: (g) => g.fullName,
      render: (g) => <span className="font-medium text-stone-900 dark:text-stone-100">{g.fullName}</span>,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (g) => (
        <div>
          <p>{g.email}</p>
          <p className="font-mono-tabular text-stone-500">{g.phone}</p>
        </div>
      ),
    },
    {
      key: 'nationality',
      header: 'Nationality',
      render: (g) => g.nationality || '—',
    },
    {
      key: 'bookings',
      header: 'Bookings',
      align: 'end',
      sortValue: (g) => g.bookingCount,
      render: (g) => <span className="font-mono-tabular">{g.bookingCount}</span>,
    },
    {
      key: 'locale',
      header: 'Locale',
      render: (g) => <span className="uppercase">{g.preferredLocale}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (g) => (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setEditingGuest(g);
            setNotesDraft(g.internalNotes || '');
          }}
        >
          Notes
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="w-72">
        <Input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search guests by name, email, or phone..."
          className="h-10 bg-white dark:bg-[#1C1917]"
        />
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        rowKey={(g) => g.id}
        loading={loading}
        pageSize={10}
        emptyTitle="No guests recorded yet"
        emptyDescription="Guest records are created automatically when direct bookings are placed."
      />

      <Dialog
        open={Boolean(editingGuest)}
        onClose={() => setEditingGuest(null)}
        title={editingGuest ? `Guest Profile · ${editingGuest.fullName}` : ''}
        description={editingGuest?.email}
        size="sm"
      >
        <form onSubmit={saveGuestNotes} className="space-y-4">
          <Field label="Internal Hospitality Notes">
            <Textarea
              rows={4}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Room preferences, dietary or accessibility notes..."
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingGuest(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" loading={saving}>
              Save Notes
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
