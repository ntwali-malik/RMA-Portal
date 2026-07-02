import { useEffect, useMemo, useState } from 'react';
import {
  getCells,
  getDistricts,
  getProvinces,
  getSectors,
  getVillages,
  loadRwandaLocations,
} from '../services/locationService';
import './locationCascade.css';

const EMPTY_VALUE = {
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
};

function normalizeValue(value) {
  return {
    province: value?.province || '',
    district: value?.district || '',
    sector: value?.sector || '',
    cell: value?.cell || '',
    village: value?.village || '',
  };
}

export default function LocationCascade({
  value,
  onChange,
  levels = 5,
  required = false,
  requireFullLocation = false,
  disabled = false,
  className = '',
  lockProvince = false,
  lockDistrict = false,
}) {
  const [tree, setTree] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const current = useMemo(() => normalizeValue(value), [value]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    loadRwandaLocations()
      .then((data) => {
        if (!cancelled) {
          setTree(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err?.message || 'Could not load locations');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const provinces = useMemo(() => getProvinces(tree), [tree]);
  const districts = useMemo(
    () => getDistricts(tree, current.province),
    [tree, current.province]
  );
  const sectors = useMemo(
    () => getSectors(tree, current.province, current.district),
    [tree, current.province, current.district]
  );
  const cells = useMemo(
    () => getCells(tree, current.province, current.district, current.sector),
    [tree, current.province, current.district, current.sector]
  );
  const villages = useMemo(
    () => getVillages(tree, current.province, current.district, current.sector, current.cell),
    [tree, current.province, current.district, current.sector, current.cell]
  );

  function emit(patch) {
    onChange?.({ ...current, ...patch });
  }

  function onProvinceChange(e) {
    const province = e.target.value;
    emit({ ...EMPTY_VALUE, province });
  }

  function onDistrictChange(e) {
    const district = e.target.value;
    emit({ province: current.province, district, sector: '', cell: '', village: '' });
  }

  function onSectorChange(e) {
    const sector = e.target.value;
    emit({
      province: current.province,
      district: current.district,
      sector,
      cell: '',
      village: '',
    });
  }

  function onCellChange(e) {
    const cell = e.target.value;
    emit({
      province: current.province,
      district: current.district,
      sector: current.sector,
      cell,
      village: '',
    });
  }

  function onVillageChange(e) {
    emit({ ...current, village: e.target.value });
  }

  const provinceDistrictRequired = required || requireFullLocation;
  const lowerLevelsRequired = requireFullLocation;
  const showDistrict = levels >= 2;
  const showSector = levels >= 3;
  const showCell = levels >= 4;
  const showVillage = levels >= 5;
  const provinceLocked = lockProvince && !!current.province;
  const districtLocked = lockDistrict && !!current.district;

  return (
    <div className={`location-cascade ${className}`.trim()}>
      {loadError ? (
        <p className="location-cascade-error" role="alert">
          {loadError}
        </p>
      ) : null}
      {loading ? <p className="location-cascade-hint">Loading locations…</p> : null}

      <div className="location-cascade-row">
        <label className="member-form-field location-cascade-field">
          <span className="member-form-label">
            Province{provinceDistrictRequired ? <span className="required"> *</span> : null}
          </span>
          {provinceLocked ? (
            <>
              <input type="text" className="location-cascade-readonly" value={current.province} readOnly />
              <span className="location-cascade-locked-hint">Auto-filled from your operating area</span>
            </>
          ) : (
            <select
              value={current.province}
              onChange={onProvinceChange}
              disabled={disabled || loading || !!loadError}
              required={provinceDistrictRequired}
            >
              <option value="">Select province</option>
              {provinces.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </label>

        {showDistrict ? (
          <label className="member-form-field location-cascade-field">
            <span className="member-form-label">
              District{provinceDistrictRequired ? <span className="required"> *</span> : null}
            </span>
            {districtLocked ? (
              <>
                <input type="text" className="location-cascade-readonly" value={current.district} readOnly />
                <span className="location-cascade-locked-hint">Auto-filled from your operating area</span>
              </>
            ) : (
              <select
                value={current.district}
                onChange={onDistrictChange}
                disabled={disabled || loading || !!loadError || !current.province}
                required={provinceDistrictRequired}
              >
                <option value="">Select district</option>
                {districts.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </label>
        ) : null}
      </div>

      {showSector || showCell || showVillage ? (
        <div className="location-cascade-row">
          {showSector ? (
            <label className="member-form-field location-cascade-field">
              <span className="member-form-label">
                Sector{lowerLevelsRequired ? <span className="required"> *</span> : null}
              </span>
              <select
                value={current.sector}
                onChange={onSectorChange}
                disabled={disabled || loading || !!loadError || !current.district}
                required={lowerLevelsRequired}
              >
                <option value="">Select sector</option>
                {sectors.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {showCell ? (
            <label className="member-form-field location-cascade-field">
              <span className="member-form-label">
                Cell{lowerLevelsRequired ? <span className="required"> *</span> : null}
              </span>
              <select
                value={current.cell}
                onChange={onCellChange}
                disabled={disabled || loading || !!loadError || !current.sector}
                required={lowerLevelsRequired}
              >
                <option value="">Select cell</option>
                {cells.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {showVillage ? (
            <label className="member-form-field location-cascade-field">
              <span className="member-form-label">
                Village{lowerLevelsRequired ? <span className="required"> *</span> : null}
              </span>
              <select
                value={current.village}
                onChange={onVillageChange}
                disabled={disabled || loading || !!loadError || !current.cell}
                required={lowerLevelsRequired}
              >
                <option value="">Select village</option>
                {villages.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
