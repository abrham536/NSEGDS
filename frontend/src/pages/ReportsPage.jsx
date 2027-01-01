import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { Printer, Filter, Download, RotateCcw, Package, Send, Users, FileText, AlertTriangle } from 'lucide-react';

export const ReportsPage = () => {
  const { t } = useTranslation();
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const roleStr = String(user?.role || '').toLowerCase();
  const isDistributer = ['distributer', 'storekeeper', 'store_manager'].includes(roleStr);
  const isZoneOfficer = ['zone_officer', 'zone_expert'].includes(roleStr);
  const isWoredaOfficer = roleStr === 'woreda_officer';
  const isKebeleOfficer = roleStr === 'kebele_officer';
  const canViewOfficeSummary = isZoneOfficer || isWoredaOfficer;
  const userOfficeName = user?.location?.name || user?.locationId?.name || 'North Shewa Zone';
  const userOfficeNameAm = user?.location?.nameAm || userOfficeName;

  const availableTabs = isZoneOfficer
    ? ['summary', 'inventory', 'reconciliation', 'distribution', 'fingerprints']
    : isWoredaOfficer
      ? ['summary', 'inventory', 'reconciliation', 'beneficiaries', 'gotSummary', 'fingerprints']
      : isKebeleOfficer
        ? ['summary', 'beneficiaries', 'distribution', 'inventory', 'gotSummary', 'fingerprints']
        : ['summary', 'inventory', 'reconciliation'];

  const [reportType, setReportType] = useState('summary'); // 'summary' | 'inventory' | 'distribution' | 'beneficiaries' | 'reconciliation'
  const [summaryView, setSummaryView] = useState('office'); // 'office' | 'items'
  const activeSummaryView = canViewOfficeSummary ? summaryView : 'items';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Dropdown options & filter state
  const [locations, setLocations] = useState([]);
  const [goodsList, setGoodsList] = useState([]);
  const [filters, setFilters] = useState({
    locationId: '',
    goodsId: '',
    startDate: '',
    endDate: '',
    status: '',
    type: '',
    periodKey: '',
    level: ''
  });

  useEffect(() => {
    const loadMetadata = async () => {
      try {
        const [locRes, gRes] = await Promise.all([
          api.get('/locations'),
          api.get('/goods')
        ]);
        if (locRes.data.success) setLocations(locRes.data.data || []);
        if (gRes.data.success) setGoodsList(gRes.data.data || []);
      } catch {
        // ignore metadata load error
      }
    };
    loadMetadata();
  }, []);

  const fetchReport = async (activeFilters = filters) => {
    if (
      (reportType === 'distribution' || reportType === 'reconciliation' || reportType === 'fingerprints') &&
      activeFilters.startDate &&
      activeFilters.endDate &&
      activeFilters.startDate > activeFilters.endDate
    ) {
      setErrorMsg(
        isAm
          ? 'ከቀን ከእስከ ቀን ሊበልጥ አይችልም።'
          : 'From date cannot be after To date.'
      );
      return;
    }

    try {
      setLoading(true);
      setErrorMsg('');

      const params = {};
      if (reportType === 'summary') {
        if (activeSummaryView === 'office' && activeFilters.locationId) {
          params.locationId = activeFilters.locationId;
        }
        if (activeFilters.goodsId) params.goodsId = activeFilters.goodsId;
      } else if (reportType === 'inventory') {
        if (activeFilters.locationId) params.locationId = activeFilters.locationId;
        if (activeFilters.goodsId) params.goodsId = activeFilters.goodsId;
      } else if (reportType === 'distribution') {
        if (activeFilters.locationId) params.kebeleId = activeFilters.locationId;
        if (activeFilters.goodsId) params.goodsId = activeFilters.goodsId;
        if (activeFilters.startDate) params.startDate = activeFilters.startDate;
        if (activeFilters.endDate) params.endDate = activeFilters.endDate;
      } else if (reportType === 'beneficiaries') {
        if (activeFilters.locationId) {
          const loc = locations.find(l => l._id === activeFilters.locationId);
          if (loc?.type === 'woreda') params.woredaId = activeFilters.locationId;
          else params.kebeleId = activeFilters.locationId;
        }
        if (activeFilters.status) params.status = activeFilters.status;
      } else if (reportType === 'reconciliation') {
        if (activeFilters.locationId) params.locationId = activeFilters.locationId;
        if (activeFilters.goodsId) params.goodsId = activeFilters.goodsId;
        if (activeFilters.status) params.status = activeFilters.status;
        if (activeFilters.startDate) params.startDate = activeFilters.startDate;
        if (activeFilters.endDate) params.endDate = activeFilters.endDate;
      } else if (reportType === 'fingerprints') {
        if (activeFilters.locationId) params.locationId = activeFilters.locationId;
        if (activeFilters.status) params.status = activeFilters.status;
        if (activeFilters.startDate) params.startDate = activeFilters.startDate;
        if (activeFilters.endDate) params.endDate = activeFilters.endDate;
      } else if (reportType === 'gotSummary') {
        if (activeFilters.locationId) params.kebeleId = activeFilters.locationId;
        if (activeFilters.goodsId) params.goodsId = activeFilters.goodsId;
      }

      const endpoint = reportType === 'summary'
        ? (activeSummaryView === 'office' ? '/reports/office-summary' : '/reports/store-items')
        : ({
            inventory: '/reports/inventory',
            distribution: '/reports/distribution',
            beneficiaries: '/reports/beneficiaries',
            reconciliation: '/reports/reconciliation',
            fingerprints: '/reports/fingerprint-overrides',
            gotSummary: '/reports/got-summary'
          }[reportType] || '/reports/store-items');

      const res = await api.get(endpoint, { params });
      if (res.data.success) {
        setData(res.data.data);
      }
    } catch {
      setErrorMsg(isAm ? 'ሪፖርቱን መጫን አልተቻለም' : 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!availableTabs.includes(reportType)) {
      setReportType('summary');
      return;
    }
    fetchReport();
  }, [reportType, activeSummaryView, roleStr]);

  const handleSwitchReportType = (nextType) => {
    const empty = { locationId: '', goodsId: '', startDate: '', endDate: '', status: '', type: '', periodKey: '', level: '' };
    setFilters(empty);
    setData(null);
    setReportType(nextType);
  };

  const handleResetFilters = () => {
    const empty = { locationId: '', goodsId: '', startDate: '', endDate: '', status: '', type: '', periodKey: '', level: '' };
    setFilters(empty);
    fetchReport(empty);
  };

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const handleExportCsv = () => {
    if (!data) return;
    let headers = [];
    let rows = [];

    if (reportType === 'summary' && activeSummaryView === 'items' && data.items) {
      headers = [
        isAm ? 'እቃ' : 'Item',
        isAm ? 'መለኪያ' : 'Unit',
        isAm ? 'የተቀበለው' : 'Received',
        isAm ? 'የወጣው' : 'Given Out',
        isAm ? 'የቀረው' : 'Left'
      ];
      rows = data.items.map(r => [
        isAm ? (r.goodsNameAm || r.goodsName) : r.goodsName,
        r.unit || '',
        r.received ?? 0,
        r.givenOut ?? 0,
        r.left ?? 0
      ]);
    } else if (reportType === 'summary' && activeSummaryView === 'office' && Array.isArray(data.rows)) {
      headers = [
        isAm ? 'ቢሮ' : 'Office',
        isAm ? 'እቃ' : 'Item',
        isAm ? 'መለኪያ' : 'Unit',
        isAm ? 'የተመደበ' : 'Allocated',
        isAm ? 'የተቀበለው' : 'Received',
        isAm ? 'የወጣው' : 'Given Out',
        isAm ? 'የቀረው' : 'Left',
        isAm ? 'እጥረት' : 'Shortage'
      ];
      rows = data.rows.map(r => [
        isAm ? (r.officeNameAm || r.officeName) : r.officeName,
        isAm ? (r.goodsNameAm || r.goodsName) : r.goodsName,
        r.unit || '',
        r.allocated ?? 0,
        r.received ?? 0,
        r.givenOut ?? 0,
        r.left ?? 0,
        r.shortage ?? 0
      ]);
    } else if (reportType === 'inventory' && Array.isArray(data)) {
      headers = ['Office', 'Office Type', 'Commodity', 'Batch Number', 'Quantity', 'Unit', 'Official Price (ETB)', 'Total Value (ETB)', 'Expiry Date', 'Status'];
      rows = data.map(r => {
        const price = Number(r.goodsId?.priceCeiling || 0);
        const val = Number(((r.quantity || 0) * price).toFixed(2));
        return [
          r.locationId?.name || '',
          r.locationId?.type || '',
          r.goodsId?.name || '',
          r.batchNumber,
          r.quantity,
          r.goodsId?.unit || '',
          price,
          val,
          r.expiryDate ? new Date(r.expiryDate).toISOString().split('T')[0] : '',
          r.status
        ];
      });
    } else if (reportType === 'distribution' && data.distributions) {
      headers = ['Receipt No', 'Household Head', 'ID Number', 'Kebele', 'Period', 'Items', 'Estimated Value (ETB)', 'Date'];
      rows = data.distributions.map(d => {
        const val = (d.items || []).reduce((s, i) => s + (i.quantity || 0) * Number(i.goodsId?.priceCeiling || 0), 0);
        return [
          d.receiptNo,
          d.beneficiaryId?.headName || '',
          d.beneficiaryId?.idNumber || '',
          d.kebeleId?.name || '',
          d.periodKey,
          (d.items || []).map(i => `${i.goodsId?.name || ''}: ${i.quantity} ${i.goodsId?.unit || ''}`).join(' | '),
          Number(val.toFixed(2)),
          d.distributedAt ? new Date(d.distributedAt).toISOString().split('T')[0] : ''
        ];
      });
    } else if (reportType === 'beneficiaries' && data.beneficiaries) {
      headers = ['Household Head', 'ID Number', 'Phone', 'Kebele', 'Woreda', 'Family Size', 'Status'];
      rows = data.beneficiaries.map(b => [
        b.headName,
        b.idNumber,
        b.phone,
        b.kebeleId?.name || '',
        b.woredaId?.name || '',
        b.familySize,
        b.status
      ]);
    } else if (reportType === 'movements' && data.movements) {
      headers = ['Date', 'Office', 'Commodity', 'Batch', 'Type', 'Qty Change', 'Balance After', 'Reason', 'Actor'];
      rows = data.movements.map(m => [
        m.createdAt ? new Date(m.createdAt).toISOString() : '',
        m.locationId?.name || '',
        m.goodsId?.name || '',
        m.batchNumber,
        m.type,
        m.quantityChange,
        m.balanceAfter,
        m.reason || '',
        m.createdBy?.fullName || m.createdBy?.username || ''
      ]);
    } else if (reportType === 'allocations' && data.allocations) {
      headers = ['Allocation No', 'Period', 'Level', 'From Office', 'To Office', 'Commodity', 'Allocated Qty', 'Unit', 'Official Price (ETB)', 'Total Value (ETB)', 'Family Quota', 'Letter No', 'Authorized Distributer', 'Status'];
      rows = data.allocations.map(a => {
        const price = Number(a.unitPrice ?? a.goodsId?.priceCeiling ?? 0);
        const val = Number(((a.allocatedQuantity || 0) * price).toFixed(2));
        return [
          a.allocationNo,
          a.periodKey,
          a.level,
          a.fromLocationId?.name || '',
          a.toLocationId?.name || '',
          a.goodsId?.name || '',
          a.allocatedQuantity,
          a.goodsId?.unit || '',
          price,
          val,
          `${a.quotaPerPerson || 0}/person (max ${a.maxPerHousehold || 0})`,
          a.letterNo || 'Pending',
          a.assignedDistributerId?.fullName || '',
          a.status
        ];
      });
    } else if (reportType === 'reconciliation' && data.orders) {
      headers = ['Order No', 'Collection Letter', 'Transfer Note', 'From (Receiver)', 'To (Supplier)', 'Items (Sent / Received / Shortage)', 'Status', 'Shortage Status', 'Updated'];
      rows = data.orders.map(o => [
        o.orderNo,
        o.collectionLetterNo || '',
        o.transfer_note_number || '',
        o.fromLocationId?.name || '',
        o.toLocationId?.name || '',
        (o.items || []).map(i => `${i.goodsId?.name || ''}: Sent ${i.quantitySent || 0} / Recv ${i.quantityReceived || 0} / Short ${i.shortageQuantity || 0}`).join(' | '),
        o.status,
        o.shortage_status || 'none',
        o.updatedAt ? new Date(o.updatedAt).toISOString().split('T')[0] : ''
      ]);
    } else if (reportType === 'fingerprints' && Array.isArray(data.records)) {
      headers = ['Date', 'Kebele', 'Household', 'Collector Type', 'Result', 'Distributer', 'Override Officer', 'Override Reason'];
      rows = data.records.map(r => [
        r.createdAt ? new Date(r.createdAt).toISOString().split('T')[0] : '',
        r.kebeleId?.name || '',
        r.beneficiaryId?.headName || '',
        r.collectorType || '',
        r.status || '',
        r.distributerName || r.distributerId?.fullName || '',
        r.overrideByName || r.overrideBy?.fullName || '',
        r.overrideReason || ''
      ]);
    } else if (reportType === 'gotSummary' && Array.isArray(data.rows)) {
      headers = ['Period', 'Kebele', 'Got', 'Commodity', 'Unit', 'Verified Households', 'Need', 'Collected', 'Remaining'];
      rows = data.rows.map(r => [
        data.periodKey || '',
        r.kebeleName || '',
        r.got || '',
        r.goodsName || '',
        r.unit || '',
        r.households ?? 0,
        r.need ?? 0,
        r.collected ?? 0,
        r.remaining ?? 0
      ]);
    }

    if (headers.length === 0) return;

    const csvContent = '\uFEFF' + [
      headers.map(escapeCsv).join(','),
      ...rows.map(row => row.map(escapeCsv).join(','))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `north-shewa-${reportType}-report-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header-banner no-print">
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {t('reports.title', isAm ? 'ሪፖርቶች' : 'Reports')}
          </h2>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {t('reports.subtitle', isAm ? 'ይመልከቱ፣ ያውርዱ እና ያትሙ' : 'View, export and print')}
          </p>
        </div>

        <div className="banner-actions">
          <button onClick={handleExportCsv} className="btn btn-success" disabled={!data || loading}>
            <Download size={16} /> {t('reports.exportCsv', 'Export CSV (Excel)')}
          </button>
          <button onClick={() => window.print()} className="btn btn-secondary">
            <Printer size={16} /> {t('reports.printPdf', 'Print / Save PDF')}
          </button>
        </div>
      </div>

      {/* Role-based Report Type Segmented Tabs */}
      <div className="tab-bar no-print">
        {availableTabs.map((tabKey) => {
          const tabMeta = {
            summary: { icon: <FileText size={15} />, label: isAm ? 'ማጠቃለያ' : 'Summary' },
            inventory: { icon: <Package size={15} />, label: t('reports.inventoryTab', isAm ? 'ክምችት' : 'Stock') },
            reconciliation: { icon: <AlertTriangle size={15} />, label: t('reports.reconciliationTab', isAm ? 'መላኪያዎች' : 'Deliveries') },
            distribution: { icon: <Send size={15} />, label: t('reports.distributionTab', isAm ? 'ስርጭት' : 'Distribution') },
            beneficiaries: { icon: <Users size={15} />, label: t('reports.beneficiariesTab', isAm ? 'አባወራዎች' : 'Households') },
            gotSummary: { icon: <Users size={15} />, label: 'Got Report' },
            fingerprints: { icon: <AlertTriangle size={15} />, label: 'Fingerprint Checks (Simulation)' }
          }[tabKey];
          return (
            <button
              key={tabKey}
              type="button"
              onClick={() => handleSwitchReportType(tabKey)}
              className={`tab-pill ${reportType === tabKey ? 'active' : ''}`}
            >
              {tabMeta.icon} {tabMeta.label}
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar (only sensible filters for active tab) */}
      <div className="card no-print" style={{ padding: '1rem', marginBottom: '1.25rem', display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-muted)', fontSize: '0.85rem', fontWeight: 600 }}>
          <Filter size={15} /> {isAm ? 'ማጣሪያዎች፡' : 'Filters:'}
        </div>

        {!isKebeleOfficer && !isDistributer && !(reportType === 'summary' && activeSummaryView === 'items') && (
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '190px' }}
            value={filters.locationId}
            onChange={(e) => setFilters({ ...filters, locationId: e.target.value })}
          >
            <option value="">{isAm ? 'ሁሉም ቢሮዎች' : 'All Accessible Offices'}</option>
            {locations
              .filter(l => (reportType === 'distribution' || reportType === 'fingerprints' || reportType === 'gotSummary') ? l.type === 'kebele' : true)
              .map(loc => (
                <option key={loc._id} value={loc._id}>
                  {loc.type.toUpperCase()}: {isAm ? (loc.nameAm || loc.name) : loc.name}
                </option>
              ))}
          </select>
        )}

        {reportType !== 'beneficiaries' && reportType !== 'fingerprints' && (
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '170px' }}
            value={filters.goodsId}
            onChange={(e) => setFilters({ ...filters, goodsId: e.target.value })}
          >
            <option value="">{isAm ? 'ሁሉም ሸቀጦች' : 'All Commodities'}</option>
            {goodsList.map(g => (
              <option key={g._id} value={g._id}>{isAm ? (g.nameAm || g.name) : g.name}</option>
            ))}
          </select>
        )}

        {reportType === 'beneficiaries' && (
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '160px' }}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">{isAm ? 'ሁሉም ሁኔታዎች' : 'All Statuses'}</option>
            <option value="verified">{isAm ? 'የተረጋገጠ' : 'Verified'}</option>
            <option value="registered">{isAm ? 'ማረጋገጫ የሚጠብቅ' : 'Pending Verification'}</option>
            <option value="returned">{isAm ? 'ለማስተካከያ የተመለሰ' : 'Returned for Correction'}</option>
            <option value="suspended">{isAm ? 'የታገደ' : 'Suspended'}</option>
          </select>
        )}

        {(reportType === 'distribution' || reportType === 'reconciliation' || reportType === 'fingerprints') && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', margin: 0 }}>
                {isAm ? 'ከቀን' : 'From date'}
              </label>
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={filters.startDate}
                onChange={(e) => setFilters({ ...filters, startDate: e.target.value })}
                title={isAm ? 'ከቀን' : 'From date'}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <label style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', margin: 0 }}>
                {isAm ? 'እስከ ቀን' : 'To date'}
              </label>
              <input
                type="date"
                className="form-control"
                style={{ width: 'auto' }}
                value={filters.endDate}
                onChange={(e) => setFilters({ ...filters, endDate: e.target.value })}
                title={isAm ? 'እስከ ቀን' : 'To date'}
              />
            </div>
            {filters.startDate && filters.endDate && filters.startDate > filters.endDate && (
              <span style={{ fontSize: '0.78rem', color: '#b91c1c', fontWeight: 600 }}>
                {isAm ? 'ከቀን ከእስከ ቀን ሊበልጥ አይችልም።' : 'From date cannot be after To date.'}
              </span>
            )}
          </>
        )}

        {reportType === 'reconciliation' && (
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '160px' }}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">{isAm ? 'ሁሉም የዝውውር ሁኔታዎች' : 'All Transfer Statuses'}</option>
            <option value="dispatched">{isAm ? 'በመንገድ ላይ (ተልኳል)' : 'In Transit (Dispatched)'}</option>
            <option value="received">{isAm ? 'በሙሉ ደርሷል' : 'Received in Full'}</option>
            <option value="received_with_shortage">{isAm ? 'በእጥረት ደርሷል' : 'Received with Shortage'}</option>
          </select>
        )}

        {reportType === 'fingerprints' && (
          <select
            className="form-control"
            style={{ width: 'auto', minWidth: '170px' }}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          >
            <option value="">All Failed &amp; Overrides</option>
            <option value="failed">Failed Scans Only</option>
            <option value="overridden">Officer Overrides Only</option>
          </select>
        )}

        <button type="button" onClick={() => fetchReport()} className="btn btn-primary btn-sm">
          {isAm ? 'አጣራ' : 'Apply Filters'}
        </button>
        <button type="button" onClick={handleResetFilters} className="btn btn-secondary btn-sm">
          <RotateCcw size={14} /> {isAm ? 'ዳግም አስጀምር' : 'Reset'}
        </button>
      </div>

      {errorMsg && (
        <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '0.75rem', borderRadius: '6px', marginBottom: '1rem' }}>
          {errorMsg}
        </div>
      )}

      {/* Printable Report Content */}
      <div className="printable-document">
        <div style={{ display: 'none' }} className="print-header">
          {(() => {
            const selectedLoc = filters.locationId
              ? locations.find(l => l._id === filters.locationId)
              : null;
            const printOffice = selectedLoc
              ? (isAm ? (selectedLoc.nameAm || selectedLoc.name) : selectedLoc.name)
              : (isAm ? userOfficeNameAm : userOfficeName);
            const reportNameMap = {
              summary: activeSummaryView === 'office'
                ? (isAm ? 'የቢሮ ማጠቃለያ ሪፖርት' : 'Office Summary Report')
                : (isAm ? 'በእቃ ማጠቃለያ ሪፖርት' : 'Item Summary Report'),
              inventory: isAm ? 'የክምችት ሪፖርት' : 'Stock Report',
              distribution: isAm ? 'የስርጭት ሪፖርት' : 'Distribution Report',
              reconciliation: isAm ? 'የመላኪያና እጥረት ሪፖርት' : 'Deliveries Report',
              beneficiaries: isAm ? 'የአባወራዎች ሪፖርት' : 'Households Report',
              gotSummary: 'Got Distribution Report',
              fingerprints: 'Fingerprint Checks & Overrides Report (Simulation)'
            };
            return (
              <div style={{ borderBottom: '2px solid #0f172a', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
                <div style={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.05em', color: '#475569' }}>
                  {isAm ? 'የሰሜን ሸዋ ዞን አስተዳደር • የመሠረታዊ ሸቀጦች ስርጭት ስርዓት' : 'NORTH SHEWA ZONE ADMINISTRATION • ESSENTIAL GOODS DISTRIBUTION SYSTEM'}
                </div>
                <h2 style={{ textAlign: 'center', margin: '0.25rem 0', fontSize: '1.15rem' }}>
                  {reportNameMap[reportType] || reportType.toUpperCase()}
                </h2>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', fontSize: '0.84rem', marginTop: '0.5rem' }}>
                  <div><strong>{isAm ? 'ቢሮ፡' : 'Office:'}</strong> {printOffice}</div>
                  <div><strong>{isAm ? 'ቀን፡' : 'Date:'}</strong> {new Date().toLocaleDateString()}</div>
                  <div><strong>{isAm ? 'ያዘጋጀው፡' : 'Prepared By:'}</strong> {user?.fullName || '—'}</div>
                  <div><strong>{isAm ? 'የሪፖርት ስም፡' : 'Report Name:'}</strong> {reportNameMap[reportType] || reportType}</div>
                </div>
              </div>
            );
          })()}
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem' }}>{isAm ? 'ሪፖርት በማመንጨት ላይ...' : 'Generating report...'}</div>
        ) : (
          <div>
            {/* 0. Unified Summary Tab (By Office / By Item view switch) */}
            {reportType === 'summary' && (
              <div>
                {canViewOfficeSummary && (
                  <div className="no-print" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {isAm ? 'እይታ፡' : 'View:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setData(null); setSummaryView('office'); }}
                      className={`btn btn-sm ${activeSummaryView === 'office' ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      {isAm ? 'በቢሮ' : 'By Office'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setData(null); setSummaryView('items'); }}
                      className={`btn btn-sm ${activeSummaryView === 'items' ? 'btn-primary' : 'btn-secondary'}`}
                    >
                      {isAm ? 'በእቃ' : 'By Item'}
                    </button>
                  </div>
                )}

                {activeSummaryView === 'office' && data && Array.isArray(data.rows) && (() => {
                  const officeCount = new Set(data.rows.map(r => r.officeId)).size;
                  const itemCount = new Set(data.rows.map(r => r.goodsId)).size;
                  const inStockRows = data.rows.filter(r => Number(r.left || 0) > 0).length;
                  const shortageRows = data.rows.filter(r => Number(r.shortage || 0) > 0).length;
                  return (
                    <div>
                      <div className="grid-cards">
                        <div className="card">
                          <div className="card-title">{isAm ? 'ቢሮዎች' : 'Offices'}</div>
                          <div className="card-value">{officeCount}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'እቃዎች' : 'Items Tracked'}</div>
                          <div className="card-value" style={{ color: 'var(--primary)' }}>{itemCount}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'ክምችት ያላቸው' : 'Active Stock Rows'}</div>
                          <div className="card-value" style={{ color: 'var(--success)' }}>{inStockRows}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'እጥረት ያለባቸው' : 'Rows with Shortage'}</div>
                          <div className="card-value" style={{ color: shortageRows > 0 ? 'var(--danger)' : undefined }}>{shortageRows}</div>
                        </div>
                      </div>

                      <div className="table-container">
                        <table>
                          <thead>
                            <tr>
                              <th>{isAm ? 'ቢሮ' : 'Office'}</th>
                              <th>{isAm ? 'እቃ' : 'Item'}</th>
                              <th>{isAm ? 'መለኪያ' : 'Unit'}</th>
                              <th>{isAm ? 'የተመደበ' : 'Allocated'}</th>
                              <th>{isAm ? 'የተቀበለው' : 'Received'}</th>
                              <th>{isAm ? 'የወጣው' : 'Given Out'}</th>
                              <th>{isAm ? 'የቀረው' : 'Left'}</th>
                              <th>{isAm ? 'እጥረት' : 'Shortage'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.rows.length === 0 ? (
                              <tr>
                                <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                  {isAm ? 'ምንም የቢሮ ማጠቃለያ መረጃ አልተገኘም።' : 'No office summary records found.'}
                                </td>
                              </tr>
                            ) : (
                              data.rows.map((r, idx) => (
                                <tr key={`${r.officeId}-${r.goodsId}-${idx}`}>
                                  <td>
                                    <strong>{isAm ? (r.officeNameAm || r.officeName) : r.officeName}</strong>
                                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                                      {isAm ? (r.officeType === 'woreda' ? 'ወረዳ' : 'ቀበሌ') : r.officeType}
                                    </div>
                                  </td>
                                  <td>{isAm ? (r.goodsNameAm || r.goodsName) : r.goodsName}</td>
                                  <td>{r.unit}</td>
                                  <td>{Number(r.allocated || 0).toLocaleString()} {r.unit}</td>
                                  <td>{Number(r.received || 0).toLocaleString()} {r.unit}</td>
                                  <td>{Number(r.givenOut || 0).toLocaleString()} {r.unit}</td>
                                  <td style={{ color: Number(r.left || 0) > 0 ? '#15803d' : '#64748b', fontWeight: 700 }}>
                                    {Number(r.left || 0).toLocaleString()} {r.unit}
                                  </td>
                                  <td style={{ color: Number(r.shortage || 0) > 0 ? 'var(--danger)' : undefined, fontWeight: Number(r.shortage || 0) > 0 ? 700 : 400 }}>
                                    {Number(r.shortage || 0).toLocaleString()} {r.unit}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}

                {activeSummaryView === 'items' && data && Array.isArray(data.items) && (() => {
                  const totalItems = data.items.length;
                  const inStockItems = data.items.filter(i => Number(i.left || 0) > 0).length;
                  const givenOutItems = data.items.filter(i => Number(i.givenOut || 0) > 0).length;
                  const finishedItems = data.items.filter(i => Number(i.left || 0) <= 0).length;
                  return (
                    <div>
                      <div className="grid-cards">
                        <div className="card">
                          <div className="card-title">{isAm ? 'ጠቅላላ እቃዎች' : 'Total Items'}</div>
                          <div className="card-value">{totalItems}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'በመጋዘን ያሉ' : 'In Stock'}</div>
                          <div className="card-value" style={{ color: 'var(--success)' }}>{inStockItems}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'የወጡ እቃዎች' : 'Items Given Out'}</div>
                          <div className="card-value" style={{ color: 'var(--primary)' }}>{givenOutItems}</div>
                        </div>
                        <div className="card">
                          <div className="card-title">{isAm ? 'ያለቁ እቃዎች' : 'Finished Items'}</div>
                          <div className="card-value" style={{ color: finishedItems > 0 ? 'var(--warning)' : undefined }}>{finishedItems}</div>
                        </div>
                      </div>

                      <div className="table-container">
                        <table>
                          <thead>
                            <tr>
                              <th>{isAm ? 'እቃ' : 'Item'}</th>
                              <th>{isAm ? 'መለኪያ' : 'Unit'}</th>
                              <th>{isAm ? 'የተቀበለው' : 'Received'}</th>
                              <th>{isAm ? 'የወጣው' : 'Given Out'}</th>
                              <th>{isAm ? 'የቀረው' : 'Left'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.items.length === 0 ? (
                              <tr>
                                <td colSpan="5" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                                  {isAm ? 'ምንም የእቃ መረጃ አልተገኘም።' : 'No item records found for this office.'}
                                </td>
                              </tr>
                            ) : (
                              data.items.map(item => (
                                <tr key={item.goodsId}>
                                  <td><strong>{isAm ? (item.goodsNameAm || item.goodsName) : item.goodsName}</strong></td>
                                  <td>{item.unit}</td>
                                  <td><strong>{Number(item.received || 0).toLocaleString()} {item.unit}</strong></td>
                                  <td><strong>{Number(item.givenOut || 0).toLocaleString()} {item.unit}</strong></td>
                                  <td style={{ color: Number(item.left || 0) > 0 ? '#15803d' : '#64748b' }}>
                                    <strong>{Number(item.left || 0).toLocaleString()} {item.unit}</strong>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {/* 0c. Collection Status Report (Kebele Officer: Who Has Not Collected) */}
            {reportType === 'collectionStatus' && data && Array.isArray(data.households) && (() => {
              const filtered = data.households.filter(h => {
                if (collectionFilter === 'received' && !h.collected) return false;
                if (collectionFilter === 'not_received' && h.collected) return false;
                if (collectionSearch.trim()) {
                  const q = collectionSearch.trim().toLowerCase();
                  if (
                    !(h.headName || '').toLowerCase().includes(q) &&
                    !(h.rationCardId || '').toLowerCase().includes(q) &&
                    !(h.phone || '').toLowerCase().includes(q)
                  ) {
                    return false;
                  }
                }
                return true;
              });
              return (
                <div>
                  <div className="grid-cards">
                    <div className="card">
                      <div className="card-title">{isAm ? 'የኢትዮጵያ ወር' : 'Ethiopian Month'}</div>
                      <div className="card-value" style={{ fontSize: '1.35rem' }}>{data.periodKey}</div>
                    </div>
                    <div className="card">
                      <div className="card-title">{isAm ? 'የተረጋገጡ አባወራዎች' : 'Verified Households'}</div>
                      <div className="card-value">{data.summary?.totalVerified || 0}</div>
                    </div>
                    <div className="card">
                      <div className="card-title">{isAm ? 'የወሰዱ' : 'Received'}</div>
                      <div className="card-value" style={{ color: 'var(--success)' }}>{data.summary?.receivedCount || 0}</div>
                    </div>
                    <div className="card">
                      <div className="card-title">{isAm ? 'ያልወሰዱ' : 'Not Received'}</div>
                      <div className="card-value" style={{ color: 'var(--danger)' }}>{data.summary?.notReceivedCount || 0}</div>
                    </div>
                  </div>

                  <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {[
                        { key: 'all', label: isAm ? `ሁሉም (${data.summary?.totalVerified || 0})` : `All (${data.summary?.totalVerified || 0})` },
                        { key: 'not_received', label: isAm ? `ያልወሰዱ (${data.summary?.notReceivedCount || 0})` : `Not Received (${data.summary?.notReceivedCount || 0})` },
                        { key: 'received', label: isAm ? `የወሰዱ (${data.summary?.receivedCount || 0})` : `Received (${data.summary?.receivedCount || 0})` }
                      ].map(btn => (
                        <button
                          key={btn.key}
                          type="button"
                          className={`btn btn-sm ${collectionFilter === btn.key ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setCollectionFilter(btn.key)}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="form-control"
                      style={{ width: 'auto', minWidth: '220px' }}
                      placeholder={isAm ? 'በስም፣ ስልክ ወይም ካርድ ይፈልጉ...' : 'Search name, phone or card...'}
                      value={collectionSearch}
                      onChange={e => setCollectionSearch(e.target.value)}
                    />
                  </div>

                  <div className="table-container">
                    <table>
                      <thead>
                        <tr>
                          <th>{isAm ? 'የራሽን ካርድ' : 'Ration Card ID'}</th>
                          <th>{isAm ? 'የአባወራ ስም' : 'Household Head'}</th>
                          <th>{isAm ? 'ስልክ' : 'Phone'}</th>
                          <th>{isAm ? 'ጎጥ' : 'Got'}</th>
                          <th>{isAm ? 'ቤተሰብ' : 'Family Size'}</th>
                          <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                          <th>{isAm ? 'ደረሰኝ ቁጥር' : 'Receipt No'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.length === 0 ? (
                          <tr>
                            <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                              {isAm ? 'ምንም አባወራ አልተገኘም።' : 'No households match this filter.'}
                            </td>
                          </tr>
                        ) : (
                          filtered.map(h => (
                            <tr key={h._id}>
                              <td><code>{h.rationCardId}</code></td>
                              <td><strong>{h.headName}</strong></td>
                              <td>{h.phone || '—'}</td>
                              <td>{h.got || '—'}</td>
                              <td>{h.familySize}</td>
                              <td>
                                <span className={`badge ${h.collected ? 'badge-success' : 'badge-danger'}`}>
                                  {h.collected ? (isAm ? 'ወስዷል' : 'Received') : (isAm ? 'አልወሰደም' : 'Not Received')}
                                </span>
                              </td>
                              <td>{h.receiptNo ? <code>{h.receiptNo}</code> : '—'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* 1. Inventory / Stock Report */}
            {reportType === 'inventory' && Array.isArray(data) && (() => {
              const itemsInStockCount = new Set(
                data
                  .filter(r => Number(r.quantity || 0) > 0)
                  .map(r => (r.goodsId?._id || r.goodsId)?.toString())
                  .filter(Boolean)
              ).size;
              return (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">{isAm ? 'ንቁ የክምችት ባቾች' : 'Active Stock Batches'}</div>
                    <div className="card-value">{data.length}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'በመጋዘን ያሉ እቃዎች' : 'Items in Stock'}</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>
                      {itemsInStockCount}
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'የተገመተ የክምችት ዋጋ' : 'Estimated Stock Value'}</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>
                      {data
                        .reduce((s, r) => s + Number(r.quantity || 0) * Number(r.goodsId?.priceCeiling || 0), 0)
                        .toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                      <span style={{ fontSize: '0.85rem' }}>ETB</span>
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'ጊዜው የሚያበቃ (≤ 30 ቀናት)' : 'Expiring (≤ 30 Days)'}</div>
                    <div className="card-value" style={{ color: '#d97706' }}>
                      {
                        data.filter(r => {
                          const days = (new Date(r.expiryDate) - new Date()) / (1000 * 60 * 60 * 24);
                          return r.quantity > 0 && days <= 30;
                        }).length
                      }
                    </div>
                  </div>
                </div>

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>{isAm ? 'ቢሮ' : 'Office'}</th>
                        <th>{isAm ? 'እቃ' : 'Item'}</th>
                        <th>{isAm ? 'ብዛት' : 'Quantity'}</th>
                        <th>{isAm ? 'ዋጋ (ብር)' : 'Value (ETB)'}</th>
                        <th>{isAm ? 'የማብቂያ ቀን' : 'Expiry Date'}</th>
                        <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.length === 0 ? (
                        <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{isAm ? 'ምንም መረጃ አልተገኘም።' : 'No stock records match these filters.'}</td></tr>
                      ) : (
                        data.map((row) => {
                          const qty = Number(row.quantity || 0);
                          const isExpired = row.expiryDate && new Date(row.expiryDate) <= new Date();
                          const valEtb = qty * Number(row.goodsId?.priceCeiling || 0);
                          const statusBadgeClass = qty <= 0
                            ? 'badge-secondary'
                            : isExpired
                              ? 'badge-danger'
                              : row.status === 'available'
                                ? 'badge-success'
                                : 'badge-warning';
                          const statusText = qty <= 0
                            ? (isAm ? 'አልቋል' : 'Finished')
                            : isExpired
                              ? (isAm ? 'ጊዜው ያለፈበት' : 'Expired')
                              : (isAm ? 'ዝግጁ' : row.status);
                          return (
                            <tr key={row._id}>
                              <td><strong>{row.locationId?.name}</strong></td>
                              <td>{isAm ? (row.goodsId?.nameAm || row.goodsId?.name) : row.goodsId?.name}</td>
                              <td><strong>{qty.toLocaleString()} {row.goodsId?.unit}</strong></td>
                              <td>{valEtb.toLocaleString(undefined, { maximumFractionDigits: 2 })} ETB</td>
                              <td style={{ color: isExpired ? '#b91c1c' : undefined, fontWeight: isExpired ? 700 : 400 }}>
                                {row.expiryDate ? new Date(row.expiryDate).toLocaleDateString() : '—'}
                              </td>
                              <td><span className={`badge ${statusBadgeClass}`}>{statusText}</span></td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}

            {/* 2. Distribution Report */}
            {reportType === 'distribution' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">{isAm ? 'ጠቅላላ ስርጭቶች' : 'Total Distributions'}</div>
                    <div className="card-value">{data.totalDistributions}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'የተሰበሰበ ጥሬ ገንዘብ' : 'Cash Collected'}</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>
                      {(data.totalCashCollected || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                      <span style={{ fontSize: '0.85rem' }}>ETB</span>
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'የተሰረዙ (Reversals)' : 'Reversals'}</div>
                    <div className="card-value" style={{ color: 'var(--danger)' }}>
                      {data.reversedCount || 0}
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'የተሰራጩ እቃዎች' : 'Items Distributed'}</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>
                      {data.totalsByGoods?.length || 0}
                    </div>
                  </div>
                </div>

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>{isAm ? 'ደረሰኝ ቁጥር' : 'Receipt No'}</th>
                        <th>{isAm ? 'የአባወራ ስም' : 'Household Head'}</th>
                        <th>{isAm ? 'ቀበሌ' : 'Kebele Office'}</th>
                        <th>{isAm ? 'ወር' : 'Period'}</th>
                        <th>{isAm ? 'የተሰጡ እቃዎች' : 'Items Distributed'}</th>
                        <th>{isAm ? 'ቀን' : 'Date'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.distributions || data.distributions.length === 0 ? (
                        <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{isAm ? 'ምንም የስርጭት መረጃ አልተገኘም።' : 'No distribution records match these filters.'}</td></tr>
                      ) : (
                        data.distributions.map((d) => (
                          <tr key={d._id}>
                            <td><code>{d.receiptNo}</code></td>
                            <td><strong>{d.beneficiaryId?.headName}</strong></td>
                            <td>{isAm ? (d.kebeleId?.nameAm || d.kebeleId?.name) : d.kebeleId?.name}</td>
                            <td>{d.periodKey}</td>
                            <td>
                              {d.items?.map((item, idx) => (
                                <span key={idx} style={{ display: 'inline-block', marginRight: '8px' }}>
                                  {isAm ? (item.goodsId?.nameAm || item.goodsId?.name) : item.goodsId?.name}: <strong>{item.quantity} {item.goodsId?.unit}</strong>
                                </span>
                              ))}
                            </td>
                            <td>{new Date(d.distributedAt).toLocaleDateString()}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 3. Beneficiaries / Households Report */}
            {reportType === 'beneficiaries' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">{isAm ? 'ጠቅላላ የተመዘገቡ አባወራዎች' : 'Total Registered Households'}</div>
                    <div className="card-value">{data.summary?.totalHouseholds || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'ጠቅላላ የቤተሰብ አባላት' : 'Total Citizens Served'}</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>{data.summary?.totalIndividualsServed || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'የተረጋገጡ' : 'Verified Eligible'}</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>{data.summary?.byStatus?.verified || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'ማረጋገጫ የሚጠብቁ' : 'Pending Verification'}</div>
                    <div className="card-value" style={{ color: 'var(--warning)' }}>{data.summary?.byStatus?.registered || 0}</div>
                  </div>
                </div>

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>{isAm ? 'የአባወራ ስም' : 'Household Head'}</th>
                        <th>{isAm ? 'መታወቂያ ቁጥር' : 'ID Number'}</th>
                        <th>{isAm ? 'ቀበሌ' : 'Kebele'}</th>
                        <th>{isAm ? 'ወረዳ' : 'Woreda'}</th>
                        <th>{isAm ? 'የቤተሰብ ብዛት' : 'Family Size'}</th>
                        <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.beneficiaries || data.beneficiaries.length === 0 ? (
                        <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{isAm ? 'ምንም የአባወራ መረጃ አልተገኘም።' : 'No beneficiary households match these filters.'}</td></tr>
                      ) : (
                        data.beneficiaries.map((b) => (
                          <tr key={b._id}>
                            <td><strong>{b.headName}</strong></td>
                            <td><code>{b.idNumber}</code></td>
                            <td>{isAm ? (b.kebeleId?.nameAm || b.kebeleId?.name) : b.kebeleId?.name}</td>
                            <td>{isAm ? (b.woredaId?.nameAm || b.woredaId?.name) : b.woredaId?.name}</td>
                            <td><strong>{b.familySize}</strong> {isAm ? 'ሰዎች' : 'people'}</td>
                            <td>
                              <span className={`badge ${b.status === 'verified' ? 'badge-success' : b.status === 'suspended' ? 'badge-danger' : b.status === 'returned' ? 'badge-info' : 'badge-warning'}`}>
                                {b.status === 'verified'
                                  ? (isAm ? 'የተረጋገጠ' : 'verified')
                                  : b.status === 'registered'
                                    ? (isAm ? 'በመጠባበቅ ላይ' : 'registered')
                                    : b.status === 'returned'
                                      ? (isAm ? 'የተመለሰ' : 'returned')
                                      : b.status === 'suspended'
                                        ? (isAm ? 'የታገደ' : 'suspended')
                                        : b.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 4. Stock Movements Ledger Report */}
            {reportType === 'movements' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">Total Ledger Entries</div>
                    <div className="card-value">{data.summary?.totalMovements || 0}</div>
                  </div>
                </div>
                {Array.isArray(data.totalsByGoods) && data.totalsByGoods.length > 0 && (
                  <div className="table-container" style={{ marginBottom: '1rem' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>{isAm ? 'እቃ' : 'Item'}</th>
                          <th>{isAm ? 'መለኪያ' : 'Unit'}</th>
                          <th>{isAm ? 'የገባ' : 'Inbound'}</th>
                          <th>{isAm ? 'የወጣ' : 'Outbound'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.totalsByGoods.map(g => (
                          <tr key={g.goodsId}>
                            <td><strong>{isAm ? (g.goodsNameAm || g.goodsName) : g.goodsName}</strong></td>
                            <td>{g.unit}</td>
                            <td style={{ color: 'var(--success)', fontWeight: 700 }}>+{Number(g.totalIn || 0).toLocaleString()} {g.unit}</td>
                            <td style={{ color: 'var(--danger)', fontWeight: 700 }}>-{Number(g.totalOut || 0).toLocaleString()} {g.unit}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Timestamp</th>
                        <th>Office</th>
                        <th>Commodity</th>
                        <th>Batch</th>
                        <th>Movement Type</th>
                        <th>Change</th>
                        <th>Balance After</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.movements || data.movements.length === 0 ? (
                        <tr><td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No stock movements match these filters.</td></tr>
                      ) : (
                        data.movements.map((m) => (
                          <tr key={m._id}>
                            <td>{new Date(m.createdAt).toLocaleString()}</td>
                            <td><strong>{m.locationId?.name}</strong></td>
                            <td>{m.goodsId?.name}</td>
                            <td><code>{m.batchNumber}</code></td>
                            <td><span className="badge badge-info">{m.type?.replace('_', ' ').toUpperCase()}</span></td>
                            <td style={{ fontWeight: 700, color: m.quantityChange >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                              {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange} {m.goodsId?.unit}
                            </td>
                            <td>{m.balanceAfter} {m.goodsId?.unit}</td>
                            <td>{m.reason || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {/* 5. Monthly Allocations & Collection Letters Report */}
            {reportType === 'allocations' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">Total Allocations</div>
                    <div className="card-value">{data.summary?.totalAllocations || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Collection Letters Issued</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>{data.summary?.lettersIssued || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Completed Receipts</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>{data.summary?.received || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Total Official Value</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>
                      {(data.summary?.totalEstimatedValueEtb || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                      <span style={{ fontSize: '0.85rem' }}>ETB</span>
                    </div>
                  </div>
                </div>

                {data.totalsByGoods && data.totalsByGoods.length > 0 && (
                  <div style={{ marginBottom: '1.25rem' }}>
                    <HorizontalBarChart
                      title="Monthly Allocated Quantity by Commodity"
                      subtitle="Total allocated across offices for the selected filters"
                      items={data.totalsByGoods.map((g, idx) => ({
                        label: g.goodsName,
                        value: g.totalQuantity,
                        unit: g.unit,
                        color: ['#1e3a8a', '#16a34a', '#d97706', '#0284c7'][idx % 4]
                      }))}
                    />
                  </div>
                )}

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Period</th>
                        <th>From &rarr; To</th>
                        <th>Commodity</th>
                        <th>Quantity</th>
                        <th>Value (ETB)</th>
                        <th>Letter No</th>
                        <th>Collector</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.allocations || data.allocations.length === 0 ? (
                        <tr><td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No monthly allocations match these filters.</td></tr>
                      ) : (
                        data.allocations.map(a => {
                          const price = Number(a.unitPrice ?? a.goodsId?.priceCeiling ?? 0);
                          const val = Number(((a.allocatedQuantity || 0) * price).toFixed(2));
                          return (
                            <tr key={a._id}>
                              <td><code>{a.periodKey}</code></td>
                              <td>{a.fromLocationId?.name} &rarr; <strong>{a.toLocationId?.name}</strong></td>
                              <td>{a.goodsId?.name}</td>
                              <td><strong>{a.allocatedQuantity}</strong> {a.goodsId?.unit}</td>
                              <td>{val.toLocaleString()} ETB</td>
                              <td><code>{a.letterNo || 'Pending'}</code></td>
                              <td>{a.assignedDistributerId?.fullName || '—'}</td>
                              <td><span className="badge badge-info">{a.status?.replace(/_/g, ' ')}</span></td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. Transfers & Shortages Reconciliation Report */}
            {reportType === 'reconciliation' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">{isAm ? 'ጠቅላላ ዝውውሮች' : 'Total Transfers'}</div>
                    <div className="card-value">{data.summary?.totalTransfers || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'በሙሉ የደረሱ' : 'Received in Full'}</div>
                    <div className="card-value" style={{ color: 'var(--success)' }}>
                      {data.summary?.receivedInFull || 0}
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'እጥረት ያጋጠማቸው' : 'With Shortage'}</div>
                    <div className="card-value" style={{ color: 'var(--danger)' }}>
                      {data.summary?.withShortage || 0}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {isAm ? 'የተገመተ ኪሳራ፡' : 'Est. Loss:'} {(data.summary?.totalShortageValueEtb || 0).toLocaleString()} ETB
                    </div>
                  </div>
                  <div className="card">
                    <div className="card-title">{isAm ? 'በመንገድ ላይ' : 'In Transit'}</div>
                    <div className="card-value" style={{ color: '#0284c7' }}>
                      {data.summary?.inTransit || 0}
                    </div>
                  </div>
                </div>

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>{isAm ? 'ትዕዛዝ / ደብዳቤ' : 'Order / Letter'}</th>
                        <th>{isAm ? 'የዝውውር ሰነድ' : 'Transfer Note'}</th>
                        <th>{isAm ? 'መስመር' : 'Route'}</th>
                        <th>{isAm ? 'የተላከ / የደረሰ / እጥረት' : 'Sent / Received / Shortage'}</th>
                        <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
                        <th>{isAm ? 'የእጥረት ግምገማ' : 'Shortage Review'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.orders || data.orders.length === 0 ? (
                        <tr><td colSpan="6" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>{isAm ? 'ምንም የዝውውር መረጃ አልተገኘም።' : 'No transfer reconciliation records match these filters.'}</td></tr>
                      ) : (
                        data.orders.map(o => {
                          const statusText =
                            o.status === 'received'
                              ? (isAm ? 'ደርሷል' : 'received')
                              : o.status === 'received_with_shortage'
                                ? (isAm ? 'በእጥረት ደርሷል' : 'received with shortage')
                                : o.status === 'dispatched'
                                  ? (isAm ? 'ተልኳል' : 'dispatched')
                                  : o.status?.replace(/_/g, ' ');
                          const shortageText =
                            o.shortage_status === 'accepted'
                              ? (isAm ? 'ተቀባይነት አግኝቷል' : 'accepted')
                              : o.shortage_status === 'under_investigation'
                                ? (isAm ? 'በምርመራ ላይ' : 'under investigation')
                                : (isAm ? 'ምንም' : (o.shortage_status || 'none'));
                          return (
                          <tr key={o._id}>
                            <td>
                              <strong>{o.orderNo}</strong>
                              {o.collectionLetterNo && <div style={{ fontSize: '0.75rem' }}><code>{o.collectionLetterNo}</code></div>}
                            </td>
                            <td><code>{o.transfer_note_number || '—'}</code></td>
                            <td>
                              {isAm ? (o.toLocationId?.nameAm || o.toLocationId?.name) : o.toLocationId?.name} &rarr;{' '}
                              <strong>{isAm ? (o.fromLocationId?.nameAm || o.fromLocationId?.name) : o.fromLocationId?.name}</strong>
                            </td>
                            <td style={{ fontSize: '0.82rem' }}>
                              {(o.items || []).map((it, idx) => (
                                <div key={idx}>
                                  {isAm ? (it.goodsId?.nameAm || it.goodsId?.name) : it.goodsId?.name}:{' '}
                                  {isAm ? 'የተላከ' : 'Sent'} {it.quantitySent || 0} / {isAm ? 'የደረሰ' : 'Recv'} {it.quantityReceived || 0}
                                  {(it.shortageQuantity || 0) > 0 && (
                                    <span style={{ color: 'var(--danger)', fontWeight: 700 }}>
                                      {' '}({isAm ? 'እጥረት' : 'Short'} {it.shortageQuantity})
                                    </span>
                                  )}
                                </div>
                              ))}
                            </td>
                            <td><span className={`badge ${o.status === 'received' ? 'badge-success' : o.status === 'received_with_shortage' ? 'badge-danger' : 'badge-info'}`}>{statusText}</span></td>
                            <td>{shortageText}</td>
                          </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. Simulated Fingerprint Failures & Officer Overrides Report */}
            {reportType === 'fingerprints' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">Total Events (Simulation)</div>
                    <div className="card-value">{data.summary?.totalEvents || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Failed Scans</div>
                    <div className="card-value" style={{ color: 'var(--danger)' }}>{data.summary?.totalFailed || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Officer Overrides</div>
                    <div className="card-value" style={{ color: 'var(--warning)' }}>{data.summary?.totalOverrides || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Kebeles With Events</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>{data.summary?.kebeleCount || 0}</div>
                  </div>
                </div>

                {Array.isArray(data.countsByKebele) && data.countsByKebele.length > 0 && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    {data.countsByKebele.map(k => (
                      <span
                        key={k.kebeleId}
                        style={{
                          padding: '0.35rem 0.7rem',
                          borderRadius: '6px',
                          background: '#f8fafc',
                          border: '1px solid var(--border)',
                          fontSize: '0.82rem'
                        }}
                      >
                        <strong>{k.kebeleName}</strong>: {k.failedCount} failed, {k.overrideCount} override(s)
                      </span>
                    ))}
                  </div>
                )}

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Kebele</th>
                        <th>Household</th>
                        <th>Collector</th>
                        <th>Result</th>
                        <th>Distributer</th>
                        <th>Officer / Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.records || data.records.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                            No failed scans or officer overrides recorded.
                          </td>
                        </tr>
                      ) : (
                        data.records.map(r => (
                          <tr key={r._id}>
                            <td>{r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—'}</td>
                            <td><strong>{r.kebeleId?.name || '—'}</strong></td>
                            <td>{r.beneficiaryId?.headName || '—'}</td>
                            <td><span data-no-translate="true">{r.collectorType}</span></td>
                            <td>
                              <span
                                data-no-translate="true"
                                className={`badge ${r.status === 'overridden' ? 'badge-warning' : 'badge-danger'}`}
                              >
                                {r.status}
                              </span>
                            </td>
                            <td>{r.distributerName || r.distributerId?.fullName || '—'}</td>
                            <td>
                              {r.status === 'overridden'
                                ? `${r.overrideByName || r.overrideBy?.fullName || 'Officer'}: ${r.overrideReason || ''}`
                                : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 8. Got Summary Report (Verified Households, Need, Collected, Remaining) */}
            {reportType === 'gotSummary' && data && (
              <div>
                <div className="grid-cards">
                  <div className="card">
                    <div className="card-title">Ethiopian Period</div>
                    <div className="card-value">{data.periodKey || '—'}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Gots Tracked</div>
                    <div className="card-value">{data.summary?.totalGots || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Verified Households</div>
                    <div className="card-value" style={{ color: 'var(--primary)' }}>{data.summary?.totalHouseholds || 0}</div>
                  </div>
                  <div className="card">
                    <div className="card-title">Report Rows</div>
                    <div className="card-value">{data.summary?.rowsCount || 0}</div>
                  </div>
                </div>

                <div className="table-container">
                  <table>
                    <thead>
                      <tr>
                        <th>Kebele</th>
                        <th>Got</th>
                        <th>Commodity</th>
                        <th>Verified Households</th>
                        <th>Need</th>
                        <th>Collected</th>
                        <th>Remaining</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!data.rows || data.rows.length === 0 ? (
                        <tr>
                          <td colSpan="7" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                            No Got distribution records found for this office.
                          </td>
                        </tr>
                      ) : (
                        data.rows.map((r, idx) => (
                          <tr key={`${r.kebeleId}-${r.got}-${r.goodsId}-${idx}`}>
                            <td>{r.kebeleName}</td>
                            <td><strong>{r.got}</strong></td>
                            <td>{r.goodsName}</td>
                            <td>{r.households}</td>
                            <td><strong>{r.need} {r.unit}</strong></td>
                            <td style={{ color: 'var(--success)', fontWeight: 700 }}>{r.collected} {r.unit}</td>
                            <td style={{ color: r.remaining > 0 ? '#d97706' : 'var(--text-muted)', fontWeight: 700 }}>
                              {r.remaining} {r.unit}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
        <div
          style={{
            display: 'none',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '1.5rem',
            marginTop: '2rem',
            paddingTop: '1rem',
            borderTop: '1px dashed #cbd5e1',
            fontSize: '0.8rem'
          }}
          className="print-footer"
        >
          <div>
            <div style={{ fontWeight: 700, marginBottom: '1.75rem' }}>{isAm ? '1. ያዘጋጀው' : '1. Prepared By'}</div>
            <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
              {user?.fullName || (isAm ? 'ስም እና ፊርማ' : 'Name & Signature')}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '1.75rem' }}>{isAm ? '2. ያረጋገጠው' : '2. Reviewed By'}</div>
            <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
              {isAm ? 'ስም፣ ፊርማ እና ቀን' : 'Name, Signature & Date'}
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '1.75rem' }}>{isAm ? '3. ያጸደቀው' : '3. Approved By'}</div>
            <div style={{ borderTop: '1px solid #64748b', paddingTop: '0.25rem' }}>
              {isAm ? 'ስም፣ ፊርማ እና ቀን' : 'Name, Signature & Date'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
