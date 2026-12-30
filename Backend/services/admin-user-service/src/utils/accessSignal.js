const { setStaffEvent, staffKeys } = require('../../../../shared/utils/staffEvents');

/** Tells the open screens of these people to load their details and permissions again. */
const signalAccessChange = (res, people) => {
  const to = staffKeys(people);
  if (to.length > 0) setStaffEvent(res, { resource: 'admin_access', to });
};

module.exports = { signalAccessChange };
