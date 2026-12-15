import { jsPDF } from 'jspdf';
import { authFetch } from '../../lib/firebase';
import type { OverviewAnalyticsData } from './AdminAnalyticsCharts';

interface MonthlyReportPayload {
  currency: string;
  summary: {
    totalBookings: number;
    activeBookings: number;
    cancelledBookings: number;
    cancellationRate: number;
    totalRevenue: number;
    totalSoldNights: number;
    adr: number | null;
  };
  roomPerformance: Array<{
    nameEn: string;
    bookingsCount: number;
    nightsSold?: number;
    revenue: string | number;
  }>;
  dailyBreakdown: Array<{
    date: string;
    bookings: number;
    revenue: number;
    nights: number;
  }>;
}

export function getCurrentMonthBounds(): {
  monthKey: string;
  monthLabel: string;
  startDate: string;
  endDate: string;
} {
  const now = new Date();
  const year = now.getUTCFullYear();
  const monthIndex = now.getUTCMonth();
  const monthNum = String(monthIndex + 1).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

  const monthKey = `${year}-${monthNum}`;
  const startDate = `${monthKey}-01`;
  const endDate = `${monthKey}-${String(lastDay).padStart(2, '0')}`;
  const monthLabel = now.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return { monthKey, monthLabel, startDate, endDate };
}

function formatMoney(amount: number, currency: string): string {
  return `${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

export async function exportMonthlyRevenuePdf({
  fallbackCurrency,
  fallbackAnalytics,
}: {
  fallbackCurrency: string;
  fallbackAnalytics: OverviewAnalyticsData;
}): Promise<{ fileName: string; monthLabel: string }> {
  const { monthKey, monthLabel, startDate, endDate } = getCurrentMonthBounds();

  let reportData: MonthlyReportPayload | null = null;
  let scopedNote = 'Source: Cloud SQL PostgreSQL Monthly Ledger';

  const res = await authFetch(
    `/api/v1/admin/reports?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`,
  );

  if (res.ok) {
    reportData = await res.json();
  } else if (res.status === 403) {
    // Fallback for roles with dashboard:read but without reports:read
    const monthSeries = fallbackAnalytics.dailySeries.filter((d) =>
      d.date.startsWith(monthKey),
    );
    const totalBookings = monthSeries.reduce((s, d) => s + d.checkIns, 0);
    const totalRevenue = monthSeries.reduce((s, d) => s + d.revenue, 0);
    const totalNights = fallbackAnalytics.roomTypeBreakdown.reduce(
      (s, r) => s + r.nightsSold,
      0,
    );
    reportData = {
      currency: fallbackCurrency,
      summary: {
        totalBookings,
        activeBookings: totalBookings,
        cancelledBookings: 0,
        cancellationRate: 0,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalSoldNights: totalNights,
        adr: totalNights > 0 ? Number((totalRevenue / totalNights).toFixed(2)) : null,
      },
      roomPerformance: fallbackAnalytics.roomTypeBreakdown.map((rt) => ({
        nameEn: rt.nameEn,
        bookingsCount: rt.bookingsCount,
        nightsSold: rt.nightsSold,
        revenue: rt.revenue.toFixed(2),
      })),
      dailyBreakdown: monthSeries
        .filter((d) => d.bookings > 0 || d.revenue > 0)
        .map((d) => ({
          date: d.date,
          bookings: d.bookings,
          revenue: d.revenue,
          nights: d.occupiedUnits,
        })),
    };
    scopedNote = 'Source: Front Desk Overview Horizon (visible window summary)';
  } else {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.error || 'Unable to fetch monthly revenue report.');
  }

  if (!reportData) {
    throw new Error('No monthly report payload returned.');
  }

  const currency = reportData.currency || fallbackCurrency || 'USD';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;

  const drawFooter = (pageNum: number, totalPages: number) => {
    doc.setDrawColor(231, 229, 228);
    doc.line(margin, pageHeight - 44, pageWidth - margin, pageHeight - 44);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 113, 108);
    doc.text(
      'New Midtown Cairo · 8 Gawad Housny, 4th Floor, Downtown Cairo · +20 2 23900304',
      margin,
      pageHeight - 28,
    );
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, pageHeight - 28, {
      align: 'right',
    });
  };

  // Top dark editorial banner
  doc.setFillColor(26, 23, 21); // #1A1715
  doc.rect(0, 0, pageWidth, 96, 'F');
  doc.setFillColor(143, 98, 53); // #8F6235 bronze accent stripe
  doc.rect(0, 96, pageWidth, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(250, 248, 245);
  doc.text('NEW MIDTOWN CAIRO', margin, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(200, 155, 104);
  doc.text(`Monthly Revenue & Booking Summary · ${monthLabel}`, margin, 60);

  doc.setFontSize(8.5);
  doc.setTextColor(214, 211, 209);
  doc.text(`Period: ${startDate} to ${endDate}`, pageWidth - margin, 40, { align: 'right' });
  doc.text(`Currency: ${currency}`, pageWidth - margin, 54, { align: 'right' });
  doc.text(
    `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    pageWidth - margin,
    68,
    { align: 'right' },
  );

  let y = 126;

  // KPI Summary Strip
  const s = reportData.summary;
  const kpiCards = [
    {
      label: 'GROSS MONTHLY REVENUE',
      value: formatMoney(s.totalRevenue, currency),
      sub: `${s.totalSoldNights ?? 0} nights sold`,
    },
    {
      label: 'TOTAL RESERVATIONS',
      value: String(s.totalBookings),
      sub: `${s.activeBookings} active · ${s.cancelledBookings} cancelled`,
    },
    {
      label: 'AVERAGE DAILY RATE (ADR)',
      value: s.adr !== null ? formatMoney(s.adr, currency) : 'N/A',
      sub: 'Across priced stays',
    },
    {
      label: 'CANCELLATION RATE',
      value: `${s.cancellationRate}%`,
      sub: `${monthLabel}`,
    },
  ];

  const cardGap = 10;
  const cardWidth = (contentWidth - cardGap * 3) / 4;
  kpiCards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + cardGap);
    doc.setFillColor(250, 248, 245);
    doc.setDrawColor(231, 229, 228);
    doc.roundedRect(x, y, cardWidth, 62, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(120, 113, 108);
    doc.text(card.label, x + 9, y + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(28, 25, 23);
    doc.text(card.value, x + 9, y + 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(87, 83, 78);
    doc.text(card.sub, x + 9, y + 51);
  });

  y += 86;

  // Section 1: Room Category Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(28, 25, 23);
  doc.text('Room Category Revenue Breakdown', margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(120, 113, 108);
  doc.text(scopedNote, pageWidth - margin, y, { align: 'right' });

  y += 12;

  // Table header
  doc.setFillColor(242, 239, 233);
  doc.rect(margin, y, contentWidth, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(68, 64, 60);
  doc.text('Room Category', margin + 10, y + 15);
  doc.text('Bookings', margin + 300, y + 15, { align: 'right' });
  doc.text('Nights Sold', margin + 390, y + 15, { align: 'right' });
  doc.text(`Revenue (${currency})`, pageWidth - margin - 10, y + 15, { align: 'right' });
  y += 24;

  const rooms = reportData.roomPerformance || [];
  rooms.forEach((row, index) => {
    if (y > pageHeight - 90) {
      doc.addPage();
      y = 50;
    }
    if (index % 2 === 1) {
      doc.setFillColor(250, 248, 245);
      doc.rect(margin, y, contentWidth, 22, 'F');
    }
    doc.setDrawColor(245, 245, 244);
    doc.line(margin, y + 22, pageWidth - margin, y + 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(28, 25, 23);
    doc.text(row.nameEn, margin + 10, y + 14);
    doc.text(String(row.bookingsCount), margin + 300, y + 14, { align: 'right' });
    doc.text(String(row.nightsSold ?? 0), margin + 390, y + 14, { align: 'right' });
    doc.text(
      Number(row.revenue || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
      pageWidth - margin - 10,
      y + 14,
      { align: 'right' },
    );
    y += 22;
  });

  // Total row
  doc.setFillColor(242, 239, 233);
  doc.rect(margin, y, contentWidth, 24, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(28, 25, 23);
  doc.text('Total Room Category Contribution', margin + 10, y + 15);
  const totalRoomRev = rooms.reduce((acc, r) => acc + Number(r.revenue || 0), 0);
  const totalRoomBk = rooms.reduce((acc, r) => acc + Number(r.bookingsCount || 0), 0);
  const totalRoomNights = rooms.reduce((acc, r) => acc + Number(r.nightsSold ?? 0), 0);
  doc.text(String(totalRoomBk), margin + 300, y + 15, { align: 'right' });
  doc.text(String(totalRoomNights), margin + 390, y + 15, { align: 'right' });
  doc.text(
    formatMoney(totalRoomRev, currency),
    pageWidth - margin - 10,
    y + 15,
    { align: 'right' },
  );

  y += 38;

  // Section 2: Daily Check-In Revenue Ledger
  if (y > pageHeight - 130) {
    doc.addPage();
    y = 50;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(28, 25, 23);
  doc.text(`Daily Check-In Revenue Activity (${monthLabel})`, margin, y);
  y += 12;

  const daily = reportData.dailyBreakdown || [];
  if (daily.length === 0) {
    doc.setFillColor(250, 248, 245);
    doc.setDrawColor(231, 229, 228);
    doc.roundedRect(margin, y, contentWidth, 38, 4, 4, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(120, 113, 108);
    doc.text(
      `No active check-in reservations recorded for ${monthLabel} (${startDate} to ${endDate}).`,
      margin + 12,
      y + 23,
    );
  } else {
    doc.setFillColor(242, 239, 233);
    doc.rect(margin, y, contentWidth, 24, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(68, 64, 60);
    doc.text('Check-In Date', margin + 10, y + 15);
    doc.text('Bookings', margin + 300, y + 15, { align: 'right' });
    doc.text('Room Nights', margin + 390, y + 15, { align: 'right' });
    doc.text(`Revenue (${currency})`, pageWidth - margin - 10, y + 15, { align: 'right' });
    y += 24;

    daily.forEach((d, index) => {
      if (y > pageHeight - 72) {
        doc.addPage();
        y = 50;
      }
      if (index % 2 === 1) {
        doc.setFillColor(250, 248, 245);
        doc.rect(margin, y, contentWidth, 20, 'F');
      }
      doc.setDrawColor(245, 245, 244);
      doc.line(margin, y + 20, pageWidth - margin, y + 20);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(28, 25, 23);
      doc.text(d.date, margin + 10, y + 13);
      doc.text(String(d.bookings), margin + 300, y + 13, { align: 'right' });
      doc.text(String(d.nights), margin + 390, y + 13, { align: 'right' });
      doc.text(
        Number(d.revenue || 0).toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }),
        pageWidth - margin - 10,
        y + 13,
        { align: 'right' },
      );
      y += 20;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    drawFooter(p, pageCount);
  }

  const fileName = `new-midtown-revenue-${monthKey}.pdf`;
  doc.save(fileName);
  return { fileName, monthLabel };
}
