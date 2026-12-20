const express = require('express')
const authenticate = require('../middleware/auth')
const asyncHandler = require('../utils/asyncHandler')
const notificationController = require('../controllers/notificationController')

const router = express.Router()

router.use(authenticate)

router.get('/', asyncHandler(notificationController.listNotifications))
router.get('/unread-count', asyncHandler(notificationController.getUnreadCount))
router.post('/read-all', asyncHandler(notificationController.markAllRead))
router.patch('/:id(\\d+)/read', asyncHandler(notificationController.markRead))

module.exports = router
