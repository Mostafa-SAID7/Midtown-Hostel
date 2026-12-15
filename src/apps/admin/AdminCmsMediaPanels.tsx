import { useEffect, useState } from 'react';
import { Check, Download, HelpCircle, ImagePlus, Link2, MoreVertical, Plus, Trash2, Upload } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type { Locale, ThemeMode } from '../../shared/types';
import {
  Alert,
  Button,
  DataTable,
  DatePicker,
  Dialog,
  DropdownMenu,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  Tooltip,
  useToast,
  type DataColumn,
} from '../../components/ui';
import { ReportsAnalyticsCharts } from './AdminAnalyticsCharts';

export function AdminContentPanel({ locale }: { locale: Locale }) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState('pages');
  const [pages, setPages] = useState<any[]>([]);
  const [faqList, setFaqList] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [selectedPage, setSelectedPage] = useState<any | null>(null);
  const [faqDialogOpen, setFaqDialogOpen] = useState(false);
  const [faqForm, setFaqForm] = useState({
    categoryEn: 'Booking & Stay',
    categoryAr: 'الحجز والإقامة',
    questionEn: '',
    questionAr: '',
    answerEn: '',
    answerAr: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/content');
      const data = await res.json();
      if (res.ok) {
        setPages(data.pages || []);
        setFaqList(data.faqs || []);
        setReviews(data.reviews || []);
        setMessages(data.contactMessages || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const savePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPage) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/admin/content/${selectedPage.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          titleEn: selectedPage.titleEn,
          titleAr: selectedPage.titleAr,
          subtitleEn: selectedPage.subtitleEn,
          subtitleAr: selectedPage.subtitleAr,
          bodyEn: selectedPage.bodyEn,
          bodyAr: selectedPage.bodyAr,
          status: selectedPage.status,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to update page');
      }
      notify({
        tone: 'success',
        title: 'CMS Page Published',
        description: `/${selectedPage.slug} updated in English and Arabic.`,
      });
      setSelectedPage(null);
      await load();
    } catch (err: any) {
      notify({ tone: 'error', title: 'Save Failed', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const submitFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/v1/admin/faqs', {
        method: 'POST',
        body: JSON.stringify({
          ...faqForm,
          isPublished: true,
          sortOrder: faqList.length + 1,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Failed to create FAQ');
      }
      notify({ tone: 'success', title: 'FAQ Added' });
      setFaqDialogOpen(false);
      setFaqForm({
        categoryEn: 'Booking & Stay',
        categoryAr: 'الحجز والإقامة',
        questionEn: '',
        questionAr: '',
        answerEn: '',
        answerAr: '',
      });
      await load();
    } catch (err: any) {
      notify({ tone: 'error', title: 'FAQ Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const toggleReviewApproval = async (id: number, isApproved: boolean) => {
    const res = await authFetch(`/api/v1/admin/reviews/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isApproved }),
    });
    if (res.ok) {
      notify({
        tone: 'success',
        title: isApproved ? 'Review Approved' : 'Review Unpublished',
      });
      await load();
    }
  };

  const markMessageStatus = async (id: number, status: string) => {
    const res = await authFetch(`/api/v1/admin/contact-messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Message Status Updated' });
      await load();
    }
  };

  const faqColumns: DataColumn<any>[] = [
    {
      key: 'category',
      header: 'Category',
      render: (f) => (locale === 'ar' ? f.categoryAr : f.categoryEn),
    },
    {
      key: 'question',
      header: 'Question',
      render: (f) => (
        <div>
          <p className="font-medium text-stone-900 dark:text-stone-100">{f.questionEn}</p>
          <p className="text-stone-500" dir="rtl">
            {f.questionAr}
          </p>
        </div>
      ),
    },
    {
      key: 'published',
      header: 'Status',
      render: (f) => (f.isPublished ? 'Published' : 'Draft'),
    },
  ];

  return (
    <div className="space-y-6">
      <Tabs
        activeId={subTab}
        onChange={setSubTab}
        items={[
          { id: 'pages', label: locale === 'ar' ? 'الصفحات' : 'CMS Pages', badge: pages.length },
          { id: 'faqs', label: locale === 'ar' ? 'الأسئلة الشائعة' : 'FAQs', badge: faqList.length },
          { id: 'reviews', label: locale === 'ar' ? 'التقييمات' : 'Direct Reviews', badge: reviews.length },
          { id: 'inbox', label: locale === 'ar' ? 'الرسائل' : 'Contact Inbox', badge: messages.length },
        ]}
      />

      {subTab === 'pages' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : (
              pages.map((p) => {
                const isSelected = selectedPage?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPage({ ...p })}
                    className={`flex w-full items-center justify-between rounded-xl border p-4 text-start text-xs transition-colors ${
                      isSelected
                        ? 'border-[#8F6235] bg-[#8F6235]/5 dark:border-[#C89B68] dark:bg-[#C89B68]/10'
                        : 'border-stone-200 bg-white hover:border-[#8F6235]/60 dark:border-stone-800 dark:bg-[#1C1917]'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-stone-900 dark:text-stone-100">{p.titleEn}</p>
                      <p className="font-mono-tabular text-stone-500">
                        /{p.slug} · Rev {p.revision}
                      </p>
                    </div>
                    <span className="font-medium capitalize text-[#8F6235] dark:text-[#C89B68]">
                      {p.status}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7">
            {selectedPage ? (
              <form
                onSubmit={savePage}
                className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-lg font-semibold">Edit /{selectedPage.slug}</h3>
                  <div className="w-40">
                    <Select
                      size="sm"
                      ariaLabel="Page publish status"
                      value={selectedPage.status}
                      onChange={(val) => setSelectedPage({ ...selectedPage, status: val })}
                      options={[
                        { value: 'published', label: 'Published' },
                        { value: 'draft', label: 'Draft' },
                      ]}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Title (EN)">
                    <Input
                      type="text"
                      required
                      value={selectedPage.titleEn}
                      onChange={(e) => setSelectedPage({ ...selectedPage, titleEn: e.target.value })}
                    />
                  </Field>
                  <Field label="Title (AR)">
                    <Input
                      type="text"
                      dir="rtl"
                      required
                      value={selectedPage.titleAr}
                      onChange={(e) => setSelectedPage({ ...selectedPage, titleAr: e.target.value })}
                    />
                  </Field>
                </div>
                <Field label="Body Copy (EN)">
                  <Textarea
                    rows={4}
                    required
                    value={selectedPage.bodyEn}
                    onChange={(e) => setSelectedPage({ ...selectedPage, bodyEn: e.target.value })}
                  />
                </Field>
                <Field label="Body Copy (AR)">
                  <Textarea
                    rows={4}
                    dir="rtl"
                    required
                    value={selectedPage.bodyAr}
                    onChange={(e) => setSelectedPage({ ...selectedPage, bodyAr: e.target.value })}
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setSelectedPage(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" loading={saving}>
                    Publish Revision
                  </Button>
                </div>
              </form>
            ) : (
              <EmptyState
                title="Select a content page"
                description="Choose any page on the left to update its English and Arabic editorial copy."
              />
            )}
          </div>
        </div>
      )}

      {subTab === 'faqs' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" onClick={() => setFaqDialogOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add Bilingual FAQ</span>
            </Button>
          </div>

          <DataTable
            data={faqList}
            columns={faqColumns}
            rowKey={(f) => f.id}
            loading={loading}
            pageSize={10}
            emptyTitle="No FAQs yet"
            emptyDescription="Add verified check-in, transfer, and policy FAQs for guests."
          />

          <Dialog
            open={faqDialogOpen}
            onClose={() => setFaqDialogOpen(false)}
            title="Create Bilingual FAQ"
            description="Appears on the public FAQ accordion immediately after saving."
            size="md"
          >
            <form onSubmit={submitFaq} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Category (EN)">
                  <Input
                    type="text"
                    required
                    value={faqForm.categoryEn}
                    onChange={(e) => setFaqForm({ ...faqForm, categoryEn: e.target.value })}
                  />
                </Field>
                <Field label="Category (AR)">
                  <Input
                    type="text"
                    dir="rtl"
                    required
                    value={faqForm.categoryAr}
                    onChange={(e) => setFaqForm({ ...faqForm, categoryAr: e.target.value })}
                  />
                </Field>
                <Field label="Question (EN)">
                  <Input
                    type="text"
                    required
                    value={faqForm.questionEn}
                    onChange={(e) => setFaqForm({ ...faqForm, questionEn: e.target.value })}
                  />
                </Field>
                <Field label="Question (AR)">
                  <Input
                    type="text"
                    dir="rtl"
                    required
                    value={faqForm.questionAr}
                    onChange={(e) => setFaqForm({ ...faqForm, questionAr: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Answer (EN)">
                <Textarea
                  rows={3}
                  required
                  value={faqForm.answerEn}
                  onChange={(e) => setFaqForm({ ...faqForm, answerEn: e.target.value })}
                />
              </Field>
              <Field label="Answer (AR)">
                <Textarea
                  rows={3}
                  dir="rtl"
                  required
                  value={faqForm.answerAr}
                  onChange={(e) => setFaqForm({ ...faqForm, answerAr: e.target.value })}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setFaqDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={saving}>
                  Save FAQ
                </Button>
              </div>
            </form>
          </Dialog>
        </div>
      )}

      {subTab === 'reviews' && (
        <div className="space-y-4">
          {reviews.length === 0 ? (
            <EmptyState
              title="No guest reviews submitted yet"
              description="Verified first-party reviews submitted on the hotel website appear here for approval."
            />
          ) : (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
              {reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4 text-xs last:border-0 last:pb-0 dark:border-stone-800"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {rev.guestName} · <span className="font-mono-tabular">{rev.rating}/5</span>
                    </p>
                    <p className="text-stone-600 dark:text-stone-400">
                      {rev.commentEn || rev.commentAr}
                    </p>
                  </div>
                  <Button
                    variant={rev.isApproved ? 'outline' : 'primary'}
                    size="sm"
                    onClick={() => void toggleReviewApproval(rev.id, !rev.isApproved)}
                  >
                    {rev.isApproved ? 'Unpublish' : 'Approve & Publish'}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'inbox' && (
        <div className="space-y-4">
          {messages.length === 0 ? (
            <EmptyState
              title="Contact inbox is empty"
              description="Messages submitted from the public Contact page will appear here."
            />
          ) : (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 pb-4 text-xs last:border-0 last:pb-0 dark:border-stone-800"
                >
                  <div className="max-w-2xl space-y-1">
                    <p className="font-semibold text-stone-900 dark:text-stone-100">
                      {m.fullName} ({m.email})
                    </p>
                    <p className="font-medium text-stone-700 dark:text-stone-300">{m.subject}</p>
                    <p className="text-stone-500">{m.message}</p>
                  </div>
                  <div className="w-40">
                    <Select
                      size="sm"
                      ariaLabel={`Status for message from ${m.fullName}`}
                      value={m.status}
                      onChange={(val) => void markMessageStatus(m.id, val)}
                      options={[
                        { value: 'new', label: 'New' },
                        { value: 'in_progress', label: 'In Progress' },
                        { value: 'resolved', label: 'Resolved' },
                      ]}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminMediaPanel() {
  const { notify } = useToast();
  const [assets, setAssets] = useState<any[]>([]);
  const [roomTypes, setRoomTypes] = useState<any[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState({
    category: 'room',
    altEn: '',
    altAr: '',
    roomTypeId: '',
    isPrimary: true,
  });
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [assignAsset, setAssignAsset] = useState<any | null>(null);
  const [assignRoomId, setAssignRoomId] = useState('');
  const [assignPrimary, setAssignPrimary] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [mRes, rRes] = await Promise.all([
        authFetch('/api/v1/admin/media'),
        authFetch('/api/v1/admin/rooms'),
      ]);
      const [mData, rData] = await Promise.all([mRes.json(), rRes.json()]);
      setAssets(mData.assets || []);
      setRoomTypes(rData.roomTypes || []);
      if (rData.roomTypes?.[0] && !assignRoomId) {
        setAssignRoomId(String(rData.roomTypes[0].id));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('category', meta.category);
      fd.append('altEn', meta.altEn);
      fd.append('altAr', meta.altAr);
      if (meta.roomTypeId) fd.append('roomTypeId', meta.roomTypeId);
      fd.append('isPrimary', String(meta.isPrimary));

      const res = await authFetch('/api/v1/admin/media', { method: 'POST', body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Upload failed');

      notify({ tone: 'success', title: 'Authorized Photo Uploaded', description: meta.altEn });
      setFile(null);
      setMeta({ category: 'room', altEn: '', altAr: '', roomTypeId: '', isPrimary: true });
      await load();
    } catch (err: any) {
      notify({ tone: 'error', title: 'Upload Error', description: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleAssignRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignAsset || !assignRoomId) return;
    const res = await authFetch(`/api/v1/admin/media/${assignAsset.id}/assign-room`, {
      method: 'POST',
      body: JSON.stringify({
        roomTypeId: Number(assignRoomId),
        isPrimary: assignPrimary,
      }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Photo Assigned to Room Category' });
      setAssignAsset(null);
      await load();
    } else {
      const d = await res.json();
      notify({ tone: 'error', title: 'Assignment Failed', description: d.error });
    }
  };

  const archiveAsset = async (id: number) => {
    const res = await authFetch(`/api/v1/admin/media/${id}`, { method: 'DELETE' });
    if (res.ok) {
      notify({ tone: 'info', title: 'Photo Archived' });
      await load();
    }
  };

  return (
    <div className="space-y-8">
      <Alert tone="info" title="Rights-Verified Property Photography">
        Upload only owner-authorized JPEG, PNG, or WebP property photos. Assigned photos immediately
        replace architectural placeholders across the website.
      </Alert>

      <form
        onSubmit={handleUpload}
        className="space-y-4 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
      >
        <h2 className="font-display text-xl font-semibold">Upload Authorized Property Photo</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Image File (JPEG / PNG / WebP · Max 5MB)">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="h-11 w-full rounded-lg border border-stone-200 bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-[#12100E]"
            />
          </Field>
          <Field label="Alt Text (EN)">
            <Input
              type="text"
              required
              placeholder="Superior King Room interior"
              value={meta.altEn}
              onChange={(e) => setMeta({ ...meta, altEn: e.target.value })}
            />
          </Field>
          <Field label="Alt Text (AR)">
            <Input
              type="text"
              dir="rtl"
              required
              placeholder="غرفة كينج سوبيريور"
              value={meta.altAr}
              onChange={(e) => setMeta({ ...meta, altAr: e.target.value })}
            />
          </Field>
          <Field label="Category">
            <Select
              value={meta.category}
              onChange={(val) => setMeta({ ...meta, category: val })}
              options={[
                { value: 'hero', label: 'Hero Banner' },
                { value: 'room', label: 'Room Photography' },
                { value: 'facility', label: 'Facility' },
                { value: 'gallery', label: 'General Gallery' },
              ]}
            />
          </Field>
          <Field label="Assign to Room Type (Optional)">
            <Select
              value={meta.roomTypeId}
              onChange={(val) => setMeta({ ...meta, roomTypeId: val })}
              options={[
                { value: '', label: 'Unassigned (Gallery Only)' },
                ...roomTypes.map((rt) => ({ value: String(rt.id), label: rt.nameEn })),
              ]}
            />
          </Field>
          <div className="flex items-end">
            <Button type="submit" loading={uploading} className="w-full">
              <Upload className="h-4 w-4" />
              <span>{uploading ? 'Uploading...' : 'Upload Authorized Asset'}</span>
            </Button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full rounded-xl" />
          ))}
        </div>
      ) : assets.length === 0 ? (
        <EmptyState
          icon={<ImagePlus className="h-5 w-5" />}
          title="No property photos uploaded yet"
          description="Upload authorized property images above to activate the public gallery and room cards."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="overflow-hidden rounded-xl border border-stone-200 bg-white text-xs dark:border-stone-800 dark:bg-[#1C1917]"
            >
              <img
                src={asset.storagePath}
                alt={asset.altEn}
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-stone-900 dark:text-stone-100">{asset.altEn}</p>
                  <p className="capitalize text-stone-500">{asset.category}</p>
                </div>
                <DropdownMenu
                  align="end"
                  ariaLabel={`Options for ${asset.altEn}`}
                  trigger={
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800">
                      <MoreVertical className="h-4 w-4" />
                    </span>
                  }
                  items={[
                    {
                      id: 'assign',
                      label: 'Assign to Room Category',
                      icon: <Link2 className="h-3.5 w-3.5" />,
                      onSelect: () => setAssignAsset(asset),
                    },
                    { type: 'separator', id: 'sep' },
                    {
                      id: 'archive',
                      label: 'Archive Photo',
                      icon: <Trash2 className="h-3.5 w-3.5" />,
                      danger: true,
                      onSelect: () => void archiveAsset(asset.id),
                    },
                  ]}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(assignAsset)}
        onClose={() => setAssignAsset(null)}
        title="Assign Photo to Room Category"
        description={assignAsset?.altEn}
        size="sm"
      >
        <form onSubmit={handleAssignRoom} className="space-y-4">
          <Field label="Room Category">
            <Select
              value={assignRoomId}
              onChange={setAssignRoomId}
              options={roomTypes.map((rt) => ({ value: String(rt.id), label: rt.nameEn }))}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={assignPrimary}
              onChange={(e) => setAssignPrimary(e.target.checked)}
            />
            <span>Set as primary cover photo for this room type</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setAssignAsset(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Assign Photo
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

export function AdminStaffPanel() {
  const { notify } = useToast();
  const [data, setData] = useState<{ staff: any[]; roles: any[]; auditLogs: any[] }>({
    staff: [],
    roles: [],
    auditLogs: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/staff');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Insufficient permissions to view staff RBAC.');
        return;
      }
      setData(json);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateStaff = async (id: number, roleId: number, isActive: boolean) => {
    const res = await authFetch(`/api/v1/admin/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ roleId, isActive }),
    });
    if (res.ok) {
      notify({ tone: 'success', title: 'Staff Access Updated' });
      await load();
    } else {
      const d = await res.json();
      notify({ tone: 'error', title: 'Update Failed', description: d.error });
    }
  };

  if (error) {
    return (
      <Alert tone="warning" title="Restricted Access">
        {error}
      </Alert>
    );
  }

  const staffColumns: DataColumn<any>[] = [
    {
      key: 'member',
      header: 'Staff Member',
      sortValue: (s) => s.fullName || s.email,
      render: (s) => (
        <div>
          <p className="font-medium text-stone-900 dark:text-stone-100">{s.fullName || s.email}</p>
          <p className="text-stone-500">{s.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'RBAC Role',
      render: (s) => (
        <div className="w-52">
          <Select
            size="sm"
            ariaLabel={`Role for ${s.email}`}
            value={s.roleId ? String(s.roleId) : ''}
            onChange={(val) => void updateStaff(s.id, Number(val), s.isActive)}
            options={data.roles.map((r) => ({ value: String(r.id), label: r.nameEn }))}
          />
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'end',
      render: (s) => (
        <Button
          variant={s.isActive ? 'outline' : 'danger'}
          size="sm"
          onClick={() => void updateStaff(s.id, s.roleId, !s.isActive)}
        >
          {s.isActive ? 'Active' : 'Disabled'}
        </Button>
      ),
    },
  ];

  const auditColumns: DataColumn<any>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (l) => <span className="font-semibold">{l.action}</span>,
    },
    {
      key: 'entity',
      header: 'Target',
      render: (l) => (
        <span>
          {l.entityType} #{l.entityId || '—'}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Staff User',
      render: (l) => l.actorEmail || 'system',
    },
    {
      key: 'time',
      header: 'Timestamp',
      align: 'end',
      render: (l) => (
        <span className="font-mono-tabular text-stone-500">
          {new Date(l.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <DataTable
        data={data.staff}
        columns={staffColumns}
        rowKey={(s) => s.id}
        loading={loading}
        pageSize={10}
      />

      <div className="space-y-3">
        <h3 className="font-display text-lg font-semibold">Recent Security & Operations Audit Log</h3>
        <DataTable
          data={data.auditLogs}
          columns={auditColumns}
          rowKey={(l) => l.id}
          loading={loading}
          pageSize={8}
        />
      </div>
    </div>
  );
}

export function AdminSettingsReportsPanel({
  locale = 'en',
  theme = 'light',
}: {
  locale?: Locale;
  theme?: ThemeMode;
}) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState('reports');
  const [hotel, setHotel] = useState<any | null>(null);
  const [sot, setSot] = useState<any[]>([]);
  const [reports, setReports] = useState<any | null>(null);
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async (sDate = startDate, eDate = endDate) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (sDate) qs.set('startDate', sDate);
      if (eDate) qs.set('endDate', eDate);
      const [sRes, repRes] = await Promise.all([
        authFetch('/api/v1/admin/settings'),
        authFetch(`/api/v1/admin/reports?${qs.toString()}`),
      ]);
      const [sData, repData] = await Promise.all([sRes.json(), repRes.json()]);
      setHotel(sData.hotel || null);
      setSot(sData.sourceOfTruth || []);
      setReports(repData);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotel) return;
    setSaving(true);
    try {
      const res = await authFetch('/api/v1/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          phonePrimary: hotel.phonePrimary,
          phoneSecondary: hotel.phoneSecondary,
          publicEmail: hotel.publicEmail || null,
          checkInTime: hotel.checkInTime,
          checkOutTime: hotel.checkOutTime,
          defaultCurrency: hotel.defaultCurrency,
          taxRatePercent:
            hotel.taxRatePercent !== null && hotel.taxRatePercent !== ''
              ? Number(hotel.taxRatePercent)
              : null,
          cityTaxPerNight:
            hotel.cityTaxPerNight !== null && hotel.cityTaxPerNight !== ''
              ? Number(hotel.cityTaxPerNight)
              : null,
          cancellationPolicyEn: hotel.cancellationPolicyEn || null,
          cancellationPolicyAr: hotel.cancellationPolicyAr || null,
          directBookingPaymentMode: hotel.directBookingPaymentMode,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to save settings');
      notify({
        tone: 'success',
        title: 'Property Settings Saved',
        description: 'Changes persisted to Cloud SQL PostgreSQL.',
      });
    } catch (err: any) {
      notify({ tone: 'error', title: 'Save Failed', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const downloadReportCsv = async () => {
    const qs = new URLSearchParams({ format: 'csv' });
    if (startDate) qs.set('startDate', startDate);
    if (endDate) qs.set('endDate', endDate);
    const res = await authFetch(`/api/v1/admin/reports?${qs.toString()}`);
    const csv = await res.text();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `new-midtown-room-performance-${startDate || 'all'}-to-${endDate || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify({ tone: 'info', title: locale === 'ar' ? 'تم تنزيل تقرير الإيرادات' : 'Revenue Report Downloaded' });
  };

  const reportColumns: DataColumn<any>[] = [
    {
      key: 'category',
      header: locale === 'ar' ? 'فئة الغرفة' : 'Room Category',
      sortValue: (rp) => (locale === 'ar' ? rp.nameAr : rp.nameEn),
      render: (rp) => <span className="font-medium">{locale === 'ar' ? rp.nameAr : rp.nameEn}</span>,
    },
    {
      key: 'bookings',
      header: locale === 'ar' ? 'الحجوزات' : 'Bookings',
      align: 'end',
      sortValue: (rp) => rp.bookingsCount,
      render: (rp) => <span className="font-mono-tabular">{rp.bookingsCount}</span>,
    },
    {
      key: 'nightsSold',
      header: locale === 'ar' ? 'الليالي المباعة' : 'Nights Sold',
      align: 'end',
      sortValue: (rp) => rp.nightsSold ?? 0,
      render: (rp) => <span className="font-mono-tabular">{rp.nightsSold ?? 0}</span>,
    },
    {
      key: 'revenue',
      header: locale === 'ar' ? 'إجمالي الإيراد' : 'Gross Room Revenue',
      align: 'end',
      sortValue: (rp) => Number(rp.revenue || 0),
      render: (rp) => (
        <span className="font-mono-tabular">
          {rp.revenue} {reports?.currency || hotel?.defaultCurrency || 'USD'}
        </span>
      ),
    },
  ];

  const sotColumns: DataColumn<any>[] = [
    {
      key: 'field',
      header: 'Data Category',
      sortValue: (item) => item.dataCategory,
      render: (item) => <span className="font-medium">{item.dataCategory}</span>,
    },
    {
      key: 'val',
      header: 'Verified Value',
      render: (item) => <span className="text-stone-600 dark:text-stone-400">{item.originalValue}</span>,
    },
    {
      key: 'class',
      header: 'Classification',
      render: (item) => item.classification.replace(/_/g, ' '),
    },
    {
      key: 'publish',
      header: 'Publish Status',
      align: 'end',
      render: (item) => (
        <span className={item.safeToPublish ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
          {item.safeToPublish ? 'Published' : 'Pending Owner'}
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
          { id: 'reports', label: 'Revenue & Reports' },
          { id: 'settings', label: 'Property Settings & Policies' },
          { id: 'sot', label: 'Source-of-Truth Registry', badge: sot.length },
        ]}
      />

      {subTab === 'reports' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1917]">
            <div>
              <h2 className="font-display text-xl font-semibold">
                {locale === 'ar'
                  ? 'تقارير الأداء والإيرادات المالية'
                  : 'Room Performance & Revenue Analytics'}
              </h2>
              <p className="mt-0.5 text-xs text-stone-500">
                {locale === 'ar'
                  ? 'تصفية حسب تاريخ الوصول لتحديث الرسوم البيانية وتصدير CSV.'
                  : 'Filter by check-in window to update charts and export room category CSV.'}
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <Field label={locale === 'ar' ? 'من تاريخ' : 'From Date'}>
                  <DatePicker
                    locale={locale}
                    value={startDate}
                    onChange={setStartDate}
                  />
                </Field>
              </div>
              <div className="w-40">
                <Field label={locale === 'ar' ? 'إلى تاريخ' : 'To Date'}>
                  <DatePicker
                    locale={locale}
                    value={endDate}
                    onChange={setEndDate}
                  />
                </Field>
              </div>
              <Button variant="outline" size="sm" onClick={() => void load(startDate, endDate)}>
                {locale === 'ar' ? 'تحديث التقرير' : 'Apply Range'}
              </Button>
              <Button size="sm" onClick={downloadReportCsv}>
                <Download className="h-3.5 w-3.5" />
                <span>{locale === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
              </Button>
            </div>
          </div>

          {reports?.summary && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                <p className="text-xs text-stone-500">
                  {locale === 'ar' ? 'إجمالي الحجوزات' : 'Range Bookings'}
                </p>
                <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                  {reports.summary.totalBookings}
                </p>
                <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                  {reports.summary.activeBookings} active · {reports.summary.cancelledBookings} cancelled
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                <p className="text-xs text-stone-500">
                  {locale === 'ar' ? 'إجمالي الإيراد' : 'Gross Revenue'}
                </p>
                <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                  {reports.summary.totalRevenue} {reports.currency || hotel?.defaultCurrency || 'USD'}
                </p>
                <p className="font-mono-tabular mt-1 text-[11px] text-stone-500">
                  {reports.summary.totalSoldNights ?? 0} {locale === 'ar' ? 'ليلة مباعة' : 'nights sold'}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                <p className="text-xs text-stone-500">
                  {locale === 'ar' ? 'متوسط السعر اليومي' : 'Average Daily Rate'}
                </p>
                <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                  {reports.summary.adr !== null
                    ? `${reports.summary.adr} ${reports.currency || hotel?.defaultCurrency || 'USD'}`
                    : '—'}
                </p>
                <p className="mt-1 text-[11px] text-stone-500">
                  {locale === 'ar' ? 'من الغرف المسعرة' : 'Across priced stays'}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1917]">
                <p className="text-xs text-stone-500">
                  {locale === 'ar' ? 'نسبة الإلغاء' : 'Cancellation Rate'}
                </p>
                <p className="font-mono-tabular mt-1 text-2xl font-semibold">
                  {reports.summary.cancellationRate}%
                </p>
                <p className="mt-1 text-[11px] text-stone-500">
                  {locale === 'ar' ? 'ضمن النطاق الزمني' : 'Selected window'}
                </p>
              </div>
            </div>
          )}

          {!loading && reports && (
            <ReportsAnalyticsCharts
              locale={locale}
              theme={theme}
              currency={reports.currency || hotel?.defaultCurrency || 'USD'}
              roomPerformance={reports.roomPerformance || []}
              dailyBreakdown={reports.dailyBreakdown || []}
            />
          )}

          <DataTable
            data={reports?.roomPerformance || []}
            columns={reportColumns}
            rowKey={(rp) => rp.roomTypeId}
            loading={loading}
            pageSize={10}
          />
        </div>
      )}

      {subTab === 'settings' && hotel && (
        <form
          onSubmit={saveSettings}
          className="space-y-5 rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1917]"
        >
          <h2 className="font-display text-xl font-semibold">Property Settings, Taxes & Policies</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Primary Phone">
              <Input
                type="text"
                value={hotel.phonePrimary}
                onChange={(e) => setHotel({ ...hotel, phonePrimary: e.target.value })}
              />
            </Field>
            <Field label="Secondary Phone">
              <Input
                type="text"
                value={hotel.phoneSecondary || ''}
                onChange={(e) => setHotel({ ...hotel, phoneSecondary: e.target.value })}
              />
            </Field>
            <Field
              label={
                <>
                  <span>Public Email</span>
                  <Tooltip content="Displayed publicly on Contact and footer only after owner verification.">
                    <HelpCircle className="h-3.5 w-3.5 text-stone-400" />
                  </Tooltip>
                </>
              }
            >
              <Input
                type="email"
                placeholder="reservations@..."
                value={hotel.publicEmail || ''}
                onChange={(e) => setHotel({ ...hotel, publicEmail: e.target.value })}
              />
            </Field>
            <Field label="Default Currency">
              <Select
                value={hotel.defaultCurrency}
                onChange={(val) => setHotel({ ...hotel, defaultCurrency: val })}
                options={[
                  { value: 'USD', label: 'USD · US Dollar' },
                  { value: 'EGP', label: 'EGP · Egyptian Pound' },
                  { value: 'EUR', label: 'EUR · Euro' },
                  { value: 'GBP', label: 'GBP · British Pound' },
                ]}
              />
            </Field>
            <Field label="Tax Rate (%)">
              <Input
                type="number"
                step="0.01"
                placeholder="Unconfigured"
                value={hotel.taxRatePercent ?? ''}
                onChange={(e) => setHotel({ ...hotel, taxRatePercent: e.target.value })}
              />
            </Field>
            <Field label="Direct Booking Mode">
              <Select
                value={hotel.directBookingPaymentMode}
                onChange={(val) => setHotel({ ...hotel, directBookingPaymentMode: val })}
                options={[
                  { value: 'pending_confirmation', label: 'Pending Front Desk Confirmation' },
                  { value: 'manual_on_arrival', label: 'Pay at Hotel on Arrival' },
                  { value: 'gateway', label: 'Online Payment Gateway' },
                ]}
              />
            </Field>
            <Field label="Check-in Time">
              <Input
                type="text"
                value={hotel.checkInTime}
                onChange={(e) => setHotel({ ...hotel, checkInTime: e.target.value })}
              />
            </Field>
            <Field label="Check-out Time">
              <Input
                type="text"
                value={hotel.checkOutTime}
                onChange={(e) => setHotel({ ...hotel, checkOutTime: e.target.value })}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Cancellation Policy (EN)">
              <Textarea
                rows={3}
                placeholder="Leave blank until owner confirms official cancellation terms..."
                value={hotel.cancellationPolicyEn || ''}
                onChange={(e) => setHotel({ ...hotel, cancellationPolicyEn: e.target.value })}
              />
            </Field>
            <Field label="Cancellation Policy (AR)">
              <Textarea
                rows={3}
                dir="rtl"
                placeholder="اتركه فارغاً حتى اعتماد سياسة الإلغاء..."
                value={hotel.cancellationPolicyAr || ''}
                onChange={(e) => setHotel({ ...hotel, cancellationPolicyAr: e.target.value })}
              />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              <Check className="h-4 w-4" />
              <span>Save Hotel Settings</span>
            </Button>
          </div>
        </form>
      )}

      {subTab === 'sot' && (
        <DataTable
          data={sot}
          columns={sotColumns}
          rowKey={(item) => item.id}
          loading={loading}
          pageSize={15}
        />
      )}
    </div>
  );
}
