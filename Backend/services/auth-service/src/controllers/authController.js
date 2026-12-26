const signupController = require("./signupController");
const loginController = require("./loginController");
const passwordController = require("./passwordController");
const sessionController = require("./sessionController");
const { issueLoginSession } = require("../utils/authHelpers");

module.exports = {
  ...signupController,
  ...loginController,
  ...passwordController,
  ...sessionController,
  issueLoginSession,
};
