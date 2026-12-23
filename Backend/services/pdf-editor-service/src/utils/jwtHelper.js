const {
  loadPublicKey,
  verifyAccessToken,
  verifyRefreshToken
} = require('../../../../shared/utils/jwtContract');

const verifyToken = (token) => verifyAccessToken(token);

module.exports = {
  verifyToken,
  verifyAccessToken,
  verifyRefreshToken,
  loadPublicKey
};
