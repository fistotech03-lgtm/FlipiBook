const { requireActiveStaff } = require('../../../../shared/middlewares/adminAccess');

/** Admin session + active staff account. Module checks are applied per route. */
module.exports = {
  verifyAdmin: requireActiveStaff
};
