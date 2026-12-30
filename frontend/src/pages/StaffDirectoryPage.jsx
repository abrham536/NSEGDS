import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';
import { Users, AlertTriangle } from 'lucide-react';
import { extractApiErrorMessage } from '../utils/formValidators';

export const StaffDirectoryPage = () => {
  const { user, currentLanguage } = useAuth();
  const isAm = currentLanguage === 'am';
  const officeType = user?.location?.type || user?.locationId?.type || '';

  const [offices, setOffices] = useState([]);
  const [distributors, setDistributors] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [woredaFilter, setWoredaFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const loadDirectory = async () => {
      try {
        setLoading(true);
        setErrorMsg('');
        const res = await api.get('/users/receiving-directory');
        if (res.data.success) {
          const officeList = res.data.data?.offices || [];
          setOffices(officeList);
          const list = officeList.flatMap(office =>
            (office.distributers || []).map(d => ({
              ...d,
              woredaId: office._id,
              woredaName: office.name,
              woredaNameAm: office.nameAm || office.name
            }))
          );
          setDistributors(list);
        }
      } catch (err) {
        setErrorMsg(
          extractApiErrorMessage(
            err,
            isAm ? 'የወረዳ አከፋፋዮችን መጫን አልተቻለም' : 'Failed to load Woreda Distributors'
          )
        );
      } finally {
        setLoading(false);
      }
    };
    loadDirectory();
  }, [officeType]);

  const counts = {
    all: distributors.length,
    active: distributors.filter(d => d.status === 'active').length,
    inactive: distributors.filter(d => d.status !== 'active').length
  };

  const filteredDistributors = distributors.filter(d => {
    if (statusFilter === 'active' && d.status !== 'active') return false;
    if (statusFilter === 'inactive' && d.status === 'active') return false;
    if (woredaFilter && d.woredaId?.toString() !== woredaFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const nameMatch = (d.fullName || '').toLowerCase().includes(q);
      const userMatch = (d.username || '').toLowerCase().includes(q);
      if (!nameMatch && !userMatch) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Users size={22} color="var(--primary)" />
            {isAm ? 'ሰራተኞች' : 'Staff'}
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            {isAm
              ? 'በዞንዎ ውስጥ ያሉ የተመዘገቡ የወረዳ አከፋፋዮች (ለንባብ ብቻ)።'
              : 'Registered Woreda Distributors in your zone (read only).'}
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="alert-banner alert-danger" style={{ marginBottom: '1rem' }}>
          <AlertTriangle size={16} /> <span>{errorMsg}</span>
        </div>
      )}

      <div className="card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1rem',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}
        >
          <h3>{isAm ? 'የወረዳ አከፋፋዮች (ለንባብ ብቻ)' : 'Woreda Distributors (Read Only)'}</h3>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            marginBottom: '1rem'
          }}
        >
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {[
              { key: 'all', label: isAm ? `ሁሉም (${counts.all})` : `All (${counts.all})` },
              { key: 'active', label: isAm ? `ንቁ (${counts.active})` : `Active (${counts.active})` },
              { key: 'inactive', label: isAm ? `ቦዘኔ (${counts.inactive})` : `Inactive (${counts.inactive})` }
            ].map(btn => (
              <button
                key={btn.key}
                type="button"
                className={`btn btn-sm ${statusFilter === btn.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setStatusFilter(btn.key)}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="form-control"
              style={{ width: 'auto', minWidth: '170px' }}
              value={woredaFilter}
              onChange={e => setWoredaFilter(e.target.value)}
            >
              <option value="">{isAm ? 'ሁሉም ወረዳዎች' : 'All Woredas'}</option>
              {offices.map(w => (
                <option key={w._id} value={w._id}>
                  {isAm ? (w.nameAm || w.name) : w.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              className="form-control"
              style={{ width: 'auto', minWidth: '210px' }}
              placeholder={isAm ? 'በስም ወይም በተጠቃሚ ስም ይፈልጉ...' : 'Search name or username...'}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>{isAm ? 'ሙሉ ስም' : 'Full Name'}</th>
              <th>{isAm ? 'የተጠቃሚ ስም' : 'Username'}</th>
              <th>{isAm ? 'ሚና' : 'Role'}</th>
              <th>{isAm ? 'ቢሮ' : 'Office'}</th>
              <th>{isAm ? 'ስልክ' : 'Phone'}</th>
              <th>{isAm ? 'ሁኔታ' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  {isAm ? 'በመጫን ላይ...' : 'Loading staff...'}
                </td>
              </tr>
            ) : filteredDistributors.length === 0 ? (
              <tr>
                <td colSpan="6" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                  {isAm ? 'ምንም ሰራተኛ አልተገኘም' : 'No staff found'}
                </td>
              </tr>
            ) : (
              filteredDistributors.map(d => (
                <tr key={d._id}>
                  <td><strong>{d.fullName}</strong></td>
                  <td><code>{d.username}</code></td>
                  <td>
                    <span className="badge badge-info">
                      {isAm ? 'የወረዳ አከፋፋይ' : 'Woreda Distributor'}
                    </span>
                  </td>
                  <td>{isAm ? (d.woredaNameAm || d.woredaName) : d.woredaName}</td>
                  <td>{d.phone || '—'}</td>
                  <td>
                    <span className={`badge ${d.status === 'active' ? 'badge-success' : 'badge-danger'}`}>
                      {isAm ? (d.status === 'active' ? 'ንቁ' : 'ቦዘኔ') : d.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
