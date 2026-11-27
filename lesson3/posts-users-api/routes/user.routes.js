const Router = require('express')
const router  = new Router()
const UserController = require('../controller/user.controller') 
const validate = require('../middleware/validation')
const { createUserSchema, getUserSchema } = require('../validations/userValidation')

router.post('/user', validate(createUserSchema), UserController.createUser)
router.get('/users', UserController.getUsers)
router.get('/users/:id', validate(getUserSchema), UserController.getOneUser)
 

module.exports = router