const express = require('express')
const { body } = require('express-validator')
const authenticate = require('../middleware/auth')
const validate = require('../middleware/validate')
const asyncHandler = require('../utils/asyncHandler')
const authController = require('../controllers/authController')
const {
  usernameRule,
  loginUsernameRule,
  passwordRule,
  confirmPasswordRule,
  realNameRule,
  optionalPhoneRule,
  optionalEmailRule,
} = require('../middleware/rules')

const router = express.Router()

router.post(
  '/register',
  usernameRule(),
  passwordRule(),
  confirmPasswordRule(),
  realNameRule(),
  optionalPhoneRule(),
  optionalEmailRule(),
  validate,
  asyncHandler(authController.register),
)

router.post(
  '/login',
  loginUsernameRule(),
  body('password')
    .isString()
    .withMessage('请输入密码')
    .bail()
    .notEmpty()
    .withMessage('请输入密码')
    .bail()
    .isLength({ max: 128 })
    .withMessage('密码长度不正确'),
  body('portal').isIn(['user', 'admin']).withMessage('登录入口不正确'),
  validate,
  asyncHandler(authController.login),
)

router.get('/me', authenticate, asyncHandler(authController.me))
router.post('/logout', authenticate, asyncHandler(authController.logout))

module.exports = router
