const Location = require('../models/Location');
const User = require('../models/User');
const { successResponse, errorResponse } = require('../utils/response');
const { logAudit } = require('../middleware/audit');
const { validatePassword } = require('../utils/passwordValidator');
const { normalizeRole } = require('../middleware/auth');
const { canAccessLocation } = require('../utils/locationScope');
const { sendWelcomeCredentialsEmail } = require('../utils/mailer');

const checkUniqueUserEmail = async (emailRaw, label = 'Email') => {
  const cleanEmail = emailRaw ? String(emailRaw).trim().toLowerCase() : '';
  if (!cleanEmail) return null;
  const existing = await User.findOne({ email: cleanEmail }).select('_id').lean();
  if (existing) {
    return `${label} '${cleanEmail}' is already registered to another user.`;
  }
  return null;
};

const getLocations = async (req, res) => {
  try {
    const { type, parentId, status } = req.query;
    const filter = {};

    if (type) filter.type = type;
    if (parentId) filter.parentId = parentId;
    if (status) filter.status = status;

    const locations = await Location.find(filter)
      .populate('parentId', 'name code type')
      .sort({ type: 1, name: 1 });

    return successResponse(res, locations, 'Locations retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch locations', 500);
  }
};

const getLocationHierarchy = async (req, res) => {
  try {
    const all = await Location.find({ status: 'active' }).lean();

    const zones = all.filter(l => l.type === 'zone');
    const woredas = all.filter(l => l.type === 'woreda');
    const kebeles = all.filter(l => l.type === 'kebele');

    const tree = zones.map(zone => {
      const zoneWoredas = woredas
        .filter(w => w.parentId && w.parentId.toString() === zone._id.toString())
        .map(woreda => ({
          ...woreda,
          kebeles: kebeles.filter(k => k.parentId && k.parentId.toString() === woreda._id.toString())
        }));

      return {
        ...zone,
        woredas: zoneWoredas
      };
    });

    return successResponse(res, tree, 'Location hierarchy retrieved');
  } catch (err) {
    return errorResponse(res, 'Failed to build location hierarchy', 500);
  }
};

const getLocationById = async (req, res) => {
  try {
    const location = await Location.findById(req.params.id).populate('parentId');
    if (!location) {
      return errorResponse(res, 'Location not found', 404);
    }
    return successResponse(res, location, 'Location retrieved successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to fetch location', 500);
  }
};

const createLocation = async (req, res) => {
  try {
    const { name, nameAm, code, type, adminType, parentId } = req.body;

    if (!name || !code || !type) {
      return errorResponse(res, 'Location name, code, and type are required', 400);
    }

    const callerRole = normalizeRole(req.user?.role);
    if (callerRole === 'admin' && type !== 'zone') {
      return errorResponse(res, 'Admin can only create the Zone office. Woredas and Kebeles are created by their parent Officers.', 403);
    }
    if (callerRole === 'zone_officer' && type !== 'woreda') {
      return errorResponse(res, 'Zone Officer can only create Woreda offices.', 403);
    }
    if (callerRole === 'woreda_officer' && type !== 'kebele') {
      return errorResponse(res, 'Woreda Officer can only create Kebele offices.', 403);
    }

    let resolvedParentId = parentId || null;
    if (callerRole === 'zone_officer' && !resolvedParentId && req.user.locationId) {
      resolvedParentId = req.user.locationId._id || req.user.locationId;
    }
    if (callerRole === 'woreda_officer' && req.user.locationId) {
      resolvedParentId = req.user.locationId._id || req.user.locationId;
    }

    if (type !== 'zone' && !resolvedParentId) {
      return errorResponse(res, `${type.toUpperCase()} must have a parent office assigned`, 400);
    }

    const existing = await Location.findOne({ code: code.toUpperCase().trim() });
    if (existing) {
      return errorResponse(res, `Location code ${code} is already in use`, 409);
    }

    const resolvedAdminType =
      type === 'zone'
        ? 'ZONE'
        : type === 'kebele'
          ? 'KEBELE'
          : adminType === 'CITY_ADMIN'
            ? 'CITY_ADMIN'
            : 'RURAL_WOREDA';

    const location = await Location.create({
      name: name.trim(),
      nameAm: nameAm ? nameAm.trim() : '',
      code: code.toUpperCase().trim(),
      type,
      adminType: resolvedAdminType,
      parentId: type === 'zone' ? null : resolvedParentId
    });

    await logAudit(req, 'LOCATION_CREATE', 'Location', location._id, {
      name: location.name,
      code: location.code,
      type: location.type
    });

    return successResponse(res, location, 'Location created successfully', 201);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to create location', 500);
  }
};

const updateLocation = async (req, res) => {
  try {
    const { name, nameAm, status, parentId } = req.body;
    const location = await Location.findById(req.params.id);

    if (!location) {
      return errorResponse(res, 'Location not found', 404);
    }

    const callerRole = normalizeRole(req.user?.role);
    if (callerRole === 'admin' && location.type !== 'zone') {
      return errorResponse(res, 'Admin can only update the Zone office', 403);
    }
    if (callerRole === 'zone_officer' && location.type !== 'woreda') {
      return errorResponse(res, 'Zone Officer can only update Woreda offices', 403);
    }
    if (callerRole === 'woreda_officer') {
      const allowed = await canAccessLocation(req.user, location._id);
      if (location.type !== 'kebele' || !allowed) {
        return errorResponse(res, 'Woreda Officer can only update Kebeles inside their Woreda', 403);
      }
    }

    if (name) location.name = name.trim();
    if (nameAm !== undefined) location.nameAm = nameAm.trim();
    if (status) location.status = status;
    if (parentId !== undefined) location.parentId = parentId;

    await location.save();

    await logAudit(req, 'LOCATION_UPDATE', 'Location', location._id, {
      name: location.name,
      status: location.status
    });

    return successResponse(res, location, 'Location updated successfully');
  } catch (err) {
    return errorResponse(res, 'Failed to update location', 500);
  }
};

const getNextLocationCode = async (req, res) => {
  try {
    const { type, parentId } = req.query;
    if (!type) {
      return errorResponse(res, 'Location type is required', 400);
    }

    if (type === 'zone') {
      const zones = await Location.find({ type: 'zone' }).lean();
      const nextCode = `NSZ-${String(zones.length + 1).padStart(2, '0')}`;
      return successResponse(res, { nextCode, type }, 'Next Zone code generated');
    }

    if (type === 'woreda') {
      const woredas = await Location.find({ type: 'woreda' }).lean();
      let maxNum = 0;
      for (const w of woredas) {
        const match = (w.code || '').match(/NSZ-W(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
      const nextCode = `NSZ-W${String(maxNum + 1).padStart(2, '0')}`;
      return successResponse(res, { nextCode, type }, 'Next Woreda code generated');
    }

    if (type === 'kebele') {
      let woredaId = parentId;
      if (!woredaId && req.user && req.user.locationId) {
        woredaId = req.user.locationId._id || req.user.locationId;
      }
      if (!woredaId) {
        return errorResponse(res, 'Parent Woreda ID is required to generate Kebele code', 400);
      }
      const woreda = await Location.findById(woredaId);
      if (!woreda) {
        return errorResponse(res, 'Parent Woreda not found', 404);
      }

      const woredaCode = woreda.code || 'NSZ-W01';
      const kebeles = await Location.find({ type: 'kebele', parentId: woreda._id }).lean();
      let maxNum = 0;
      const escapedWoredaCode = woredaCode.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const regex = new RegExp(`^${escapedWoredaCode}-K(\\d+)`, 'i');
      for (const k of kebeles) {
        const match = (k.code || '').match(regex);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
      const nextCode = `${woredaCode}-K${String(maxNum + 1).padStart(2, '0')}`;
      return successResponse(res, { nextCode, parentCode: woredaCode, woredaId: woreda._id }, 'Next Kebele code generated');
    }

    return errorResponse(res, 'Unsupported type for code generation', 400);
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to generate code', 500);
  }
};

/**
 * Admin -> Zone creation + First Zone Officer provisioning (Section 3)
 */
const createZoneWithOfficer = async (req, res) => {
  try {
    const { name, nameAm, code, population = 0, householdCount = 0, officer } = req.body;
    const { fullName, username, password, phone, email } = officer;

    const cleanCode = code.toUpperCase().trim();
    const cleanUsername = username.toLowerCase().trim();

    const existingLoc = await Location.findOne({ code: cleanCode });
    if (existingLoc) {
      return errorResponse(res, `Location code '${cleanCode}' is already registered`, 409);
    }

    const existingUser = await User.findOne({ username: cleanUsername });
    if (existingUser) {
      return errorResponse(res, `Username '${cleanUsername}' is already taken`, 409);
    }

    const emailErr = await checkUniqueUserEmail(email, 'Email');
    if (emailErr) {
      return errorResponse(res, emailErr, 409);
    }

    const validation = validatePassword(password, cleanUsername);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    const zone = await Location.create({
      name: name.trim(),
      nameAm: nameAm ? nameAm.trim() : '',
      code: cleanCode,
      type: 'zone',
      adminType: 'ZONE',
      parentId: null,
      population: Number(population) || 0,
      householdCount: Number(householdCount) || 0,
      status: 'active'
    });

    const passwordHash = await User.hashPassword(password);
    const newOfficer = await User.create({
      fullName: fullName.trim(),
      username: cleanUsername,
      email: email ? email.trim() : '',
      phone: phone ? phone.trim() : '',
      passwordHash,
      role: 'zone_officer',
      locationId: zone._id,
      language: 'en',
      mustChangePassword: false,
      createdBy: req.user ? req.user._id : null,
      status: 'active'
    });

    await logAudit(req, 'PROVISION_ZONE_OFFICER', 'Location', zone._id, {
      zoneCode: zone.code,
      zoneName: zone.name,
      officerUsername: newOfficer.username
    });

    await sendWelcomeCredentialsEmail({
      to: newOfficer.email,
      fullName: newOfficer.fullName,
      username: newOfficer.username,
      password,
      role: 'zone_officer',
      officeName: zone.name,
      createdBy: req.user?.fullName || req.user?.username
    });

    const officerObj = newOfficer.toObject();
    delete officerObj.passwordHash;

    return successResponse(
      res,
      { zone, officer: officerObj },
      `Zone '${zone.name}' (${zone.code}) and Zone Officer '${newOfficer.username}' created successfully!`,
      201
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to create zone and officer', 500);
  }
};

/**
 * Zone Officer -> Woreda creation + Woreda Officer provisioning (Section 3)
 */
const createWoredaWithOfficer = async (req, res) => {
  try {
    const {
      name,
      nameAm,
      code,
      adminType = 'RURAL_WOREDA',
      population = 0,
      householdCount = 0,
      officer,
      distributer
    } = req.body;

    if (!name || !code || !officer) {
      return errorResponse(res, 'Woreda name, code, and officer details are required', 400);
    }

    const { fullName, username, password, phone, email } = officer;
    if (!fullName || !username || !password) {
      return errorResponse(res, 'Officer full name, username, and password are required', 400);
    }

    const cleanCode = code.toUpperCase().trim();
    const cleanUsername = username.toLowerCase().trim();

    const existingLoc = await Location.findOne({ code: cleanCode });
    if (existingLoc) {
      return errorResponse(res, `Location code '${cleanCode}' is already registered`, 409);
    }

    const existingUser = await User.findOne({ username: cleanUsername });
    if (existingUser) {
      return errorResponse(res, `Username '${cleanUsername}' is already taken`, 409);
    }

    const officerEmailErr = await checkUniqueUserEmail(email, 'Officer email');
    if (officerEmailErr) {
      return errorResponse(res, officerEmailErr, 409);
    }

    const validation = validatePassword(password, cleanUsername);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    let cleanDistUsername = null;
    if (distributer) {
      if (!distributer.fullName || !distributer.username || !distributer.password) {
        return errorResponse(res, 'Woreda Distributer full name, username, and password are required', 400);
      }
      cleanDistUsername = distributer.username.toLowerCase().trim();
      if (cleanDistUsername === cleanUsername) {
        return errorResponse(res, 'Woreda Officer and Woreda Distributer must have different usernames', 400);
      }
      const existingDist = await User.findOne({ username: cleanDistUsername });
      if (existingDist) {
        return errorResponse(res, `Distributer username '${cleanDistUsername}' is already taken`, 409);
      }
      const cleanOffEmail = email ? String(email).trim().toLowerCase() : '';
      const cleanDistEmail = distributer.email ? String(distributer.email).trim().toLowerCase() : '';
      if (cleanOffEmail && cleanDistEmail && cleanOffEmail === cleanDistEmail) {
        return errorResponse(res, 'Woreda Officer and Woreda Distributer must have different email addresses', 400);
      }
      const distEmailErr = await checkUniqueUserEmail(distributer.email, 'Distributer email');
      if (distEmailErr) {
        return errorResponse(res, distEmailErr, 409);
      }
      const distValidation = validatePassword(distributer.password, cleanDistUsername);
      if (!distValidation.isValid) {
        return errorResponse(res, distValidation.message, 400);
      }
    }

    let zoneId = null;
    if (req.user && req.user.locationId) {
      const callerLoc = await Location.findById(req.user.locationId._id || req.user.locationId);
      if (callerLoc && callerLoc.type === 'zone') {
        zoneId = callerLoc._id;
      }
    }
    if (!zoneId) {
      const zone = await Location.findOne({ type: 'zone' });
      if (zone) zoneId = zone._id;
    }

    if (!zoneId) {
      return errorResponse(res, 'Parent Zone office not found', 404);
    }

    const woreda = await Location.create({
      name: name.trim(),
      nameAm: nameAm ? nameAm.trim() : '',
      code: cleanCode,
      woredaCode: cleanCode,
      type: 'woreda',
      adminType: adminType || 'RURAL_WOREDA',
      parentId: zoneId,
      population: Number(population) || 0,
      householdCount: Number(householdCount) || 0,
      status: 'active'
    });

    const passwordHash = await User.hashPassword(password);
    const newOfficer = await User.create({
      fullName: fullName.trim(),
      username: cleanUsername,
      email: email ? email.trim() : '',
      phone: phone ? phone.trim() : '',
      passwordHash,
      role: 'woreda_officer',
      locationId: woreda._id,
      language: 'am',
      mustChangePassword: false,
      createdBy: req.user ? req.user._id : null,
      status: 'active'
    });

    let distributerObj = null;
    if (distributer && cleanDistUsername) {
      const distPasswordHash = await User.hashPassword(distributer.password);
      const newDist = await User.create({
        fullName: distributer.fullName.trim(),
        username: cleanDistUsername,
        email: distributer.email ? distributer.email.trim() : '',
        phone: distributer.phone ? distributer.phone.trim() : '',
        passwordHash: distPasswordHash,
        role: 'distributer',
        locationId: woreda._id,
        language: 'am',
        mustChangePassword: false,
        createdBy: req.user ? req.user._id : null,
        status: 'active'
      });
      distributerObj = newDist.toObject();
      delete distributerObj.passwordHash;
    }

    await logAudit(req, 'PROVISION_WOREDA_OFFICER', 'Location', woreda._id, {
      woredaCode: woreda.code,
      woredaName: woreda.name,
      officerUsername: newOfficer.username,
      ...(distributerObj ? { distributerUsername: distributerObj.username } : {})
    });

    await Promise.all([
      sendWelcomeCredentialsEmail({
        to: newOfficer.email,
        fullName: newOfficer.fullName,
        username: newOfficer.username,
        password,
        role: 'woreda_officer',
        officeName: woreda.name,
        createdBy: req.user?.fullName || req.user?.username
      }),
      distributerObj
        ? sendWelcomeCredentialsEmail({
            to: distributerObj.email,
            fullName: distributerObj.fullName,
            username: distributerObj.username,
            password: distributer.password,
            role: 'distributer',
            officeName: woreda.name,
            createdBy: req.user?.fullName || req.user?.username
          })
        : Promise.resolve()
    ]);

    const officerObj = newOfficer.toObject();
    delete officerObj.passwordHash;

    return successResponse(
      res,
      { woreda, officer: officerObj, ...(distributerObj ? { distributer: distributerObj } : {}) },
      distributerObj
        ? `Woreda '${woreda.name}' (${woreda.code}), Woreda Officer '${newOfficer.username}', and Woreda Distributer '${distributerObj.username}' provisioned successfully!`
        : `Woreda '${woreda.name}' (${woreda.code}) and Woreda Officer '${newOfficer.username}' provisioned successfully!`,
      201
    );
  } catch (err) {
    console.error('Error creating woreda with officer:', err);
    return errorResponse(res, err.message || 'Failed to create woreda and officer', 500);
  }
};

/**
 * Woreda Officer -> Kebele creation + Kebele Officer provisioning (Section 3)
 */
const createKebeleWithOfficer = async (req, res) => {
  try {
    const {
      name,
      nameAm,
      code,
      woredaId: incomingWoredaId,
      population = 0,
      householdCount = 0,
      gots,
      officer,
      distributer
    } = req.body;

    if (!name || !code || !officer) {
      return errorResponse(res, 'Kebele name, code, and officer details are required', 400);
    }

    const { fullName, username, password, phone, email } = officer;
    if (!fullName || !username || !password) {
      return errorResponse(res, 'Officer full name, username, and password are required', 400);
    }

    let woredaId = req.user?.locationId ? (req.user.locationId._id || req.user.locationId) : incomingWoredaId;
    if (!woredaId) {
      return errorResponse(res, 'Parent Woreda ID is required', 400);
    }

    const woreda = await Location.findById(woredaId);
    if (!woreda || woreda.type !== 'woreda') {
      return errorResponse(res, 'Valid parent Woreda was not found', 404);
    }

    const cleanCode = code.toUpperCase().trim();
    const cleanUsername = username.toLowerCase().trim();

    const existingLoc = await Location.findOne({ code: cleanCode });
    if (existingLoc) {
      return errorResponse(res, `Kebele code '${cleanCode}' is already registered`, 409);
    }

    const existingUser = await User.findOne({ username: cleanUsername });
    if (existingUser) {
      return errorResponse(res, `Username '${cleanUsername}' is already taken`, 409);
    }

    const officerEmailErr = await checkUniqueUserEmail(email, 'Officer email');
    if (officerEmailErr) {
      return errorResponse(res, officerEmailErr, 409);
    }

    const validation = validatePassword(password, cleanUsername);
    if (!validation.isValid) {
      return errorResponse(res, validation.message, 400);
    }

    let cleanDistUsername = null;
    if (distributer) {
      if (!distributer.fullName || !distributer.username || !distributer.password) {
        return errorResponse(res, 'Kebele Distributer full name, username, and password are required', 400);
      }
      cleanDistUsername = distributer.username.toLowerCase().trim();
      if (cleanDistUsername === cleanUsername) {
        return errorResponse(res, 'Kebele Officer and Kebele Distributer must have different usernames', 400);
      }
      const existingDist = await User.findOne({ username: cleanDistUsername });
      if (existingDist) {
        return errorResponse(res, `Distributer username '${cleanDistUsername}' is already taken`, 409);
      }
      const cleanOffEmail = email ? String(email).trim().toLowerCase() : '';
      const cleanDistEmail = distributer.email ? String(distributer.email).trim().toLowerCase() : '';
      if (cleanOffEmail && cleanDistEmail && cleanOffEmail === cleanDistEmail) {
        return errorResponse(res, 'Kebele Officer and Kebele Distributer must have different email addresses', 400);
      }
      const distEmailErr = await checkUniqueUserEmail(distributer.email, 'Distributer email');
      if (distEmailErr) {
        return errorResponse(res, distEmailErr, 409);
      }
      const distValidation = validatePassword(distributer.password, cleanDistUsername);
      if (!distValidation.isValid) {
        return errorResponse(res, distValidation.message, 400);
      }
    }

    const defaultGots = [
      'Got 01 (መሀል ሰፈር)',
      'Got 02 (አባይ ማዶ)',
      'Got 03 (ወይራ ሰፈር)',
      'Got 04 (ብርሃን ሰፈር)'
    ];

    const kebele = await Location.create({
      name: name.trim(),
      nameAm: nameAm ? nameAm.trim() : '',
      code: cleanCode,
      woredaCode: woreda.code,
      type: 'kebele',
      adminType: 'KEBELE',
      parentId: woreda._id,
      population: Number(population) || 0,
      householdCount: Number(householdCount) || 0,
      gots: Array.isArray(gots) && gots.length > 0 ? gots : defaultGots,
      status: 'active'
    });

    const passwordHash = await User.hashPassword(password);
    const newOfficer = await User.create({
      fullName: fullName.trim(),
      username: cleanUsername,
      email: email ? email.trim() : '',
      phone: phone ? phone.trim() : '',
      passwordHash,
      role: 'kebele_officer',
      locationId: kebele._id,
      language: 'am',
      mustChangePassword: false,
      createdBy: req.user._id,
      status: 'active'
    });

    let distributerObj = null;
    if (distributer && cleanDistUsername) {
      const distPasswordHash = await User.hashPassword(distributer.password);
      const newDist = await User.create({
        fullName: distributer.fullName.trim(),
        username: cleanDistUsername,
        email: distributer.email ? distributer.email.trim() : '',
        phone: distributer.phone ? distributer.phone.trim() : '',
        passwordHash: distPasswordHash,
        role: 'distributer',
        locationId: kebele._id,
        language: 'am',
        mustChangePassword: false,
        createdBy: req.user._id,
        status: 'active'
      });
      distributerObj = newDist.toObject();
      delete distributerObj.passwordHash;
    }

    await logAudit(req, 'PROVISION_KEBELE_OFFICER', 'Location', kebele._id, {
      kebeleCode: kebele.code,
      kebeleName: kebele.name,
      woredaCode: woreda.code,
      officerUsername: newOfficer.username,
      ...(distributerObj ? { distributerUsername: distributerObj.username } : {})
    });

    await Promise.all([
      sendWelcomeCredentialsEmail({
        to: newOfficer.email,
        fullName: newOfficer.fullName,
        username: newOfficer.username,
        password,
        role: 'kebele_officer',
        officeName: kebele.name,
        createdBy: req.user?.fullName || req.user?.username
      }),
      distributerObj
        ? sendWelcomeCredentialsEmail({
            to: distributerObj.email,
            fullName: distributerObj.fullName,
            username: distributerObj.username,
            password: distributer.password,
            role: 'distributer',
            officeName: kebele.name,
            createdBy: req.user?.fullName || req.user?.username
          })
        : Promise.resolve()
    ]);

    const officerObj = newOfficer.toObject();
    delete officerObj.passwordHash;

    return successResponse(
      res,
      { kebele, officer: officerObj, ...(distributerObj ? { distributer: distributerObj } : {}) },
      distributerObj
        ? `Kebele '${kebele.name}' (${kebele.code}), Officer '${newOfficer.username}', and Distributer '${distributerObj.username}' created successfully!`
        : `Kebele '${kebele.name}' (${kebele.code}) and Officer '${newOfficer.username}' created successfully!`,
      201
    );
  } catch (err) {
    console.error('Error creating kebele with officer:', err);
    return errorResponse(res, err.message || 'Failed to create kebele and officer', 500);
  }
};

const updateKebeleGots = async (req, res) => {
  try {
    const location = await Location.findById(req.params.id);
    if (!location) {
      return errorResponse(res, 'Kebele location not found', 404);
    }
    if (location.type !== 'kebele') {
      return errorResponse(res, 'Gots can only be configured on a Kebele office', 400);
    }

    const callerRole = normalizeRole(req.user?.role);
    const callerLocId = req.user?.locationId ? (req.user.locationId._id || req.user.locationId).toString() : '';

    if (callerRole === 'kebele_officer') {
      if (!callerLocId || location._id.toString() !== callerLocId) {
        return errorResponse(res, 'Kebele Officer can only manage Gots in their own Kebele', 403);
      }
    } else if (callerRole === 'woreda_officer') {
      const allowed = await canAccessLocation(req.user, location._id);
      if (!allowed) {
        return errorResponse(res, 'Target Kebele is outside your Woreda jurisdiction', 403);
      }
    } else {
      return errorResponse(res, 'Unauthorized to update Kebele Gots', 403);
    }

    const seen = new Set();
    const cleanedGots = [];
    for (const raw of req.body.gots || []) {
      const val = String(raw || '').trim();
      if (!val) continue;
      const key = val.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleanedGots.push(val);
      }
    }

    location.gots = cleanedGots;
    await location.save();

    await logAudit(req, 'LOCATION_GOTS_UPDATE', 'Location', location._id, {
      kebeleName: location.name,
      gotsCount: cleanedGots.length,
      gots: cleanedGots
    });

    return successResponse(res, location, 'Kebele Gots updated successfully');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to update Kebele Gots', 500);
  }
};

module.exports = {
  getLocations,
  getLocationHierarchy,
  getLocationById,
  createLocation,
  updateLocation,
  updateKebeleGots,
  getNextLocationCode,
  createZoneWithOfficer,
  createWoredaWithOfficer,
  createKebeleWithOfficer
};
