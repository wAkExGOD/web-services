const db = require('../db')
const ApiError = require('../middleware/ApiError')

class UserController { 

    async createUser(req, res, next) {
        try {
            const { name, surname } = req.body
            const existingUser = await db.query('SELECT * FROM person WHERE name = $1 AND surname = $2',[name, surname])
            if (existingUser.rows.length > 0) {
                throw ApiError.badRequest('A user with that first and last name already exists.')
            }
            const newPerson = await db.query(
                'INSERT INTO person (name, surname) VALUES ($1, $2) RETURNING *',
                [name, surname]
            )

            res.status(201).json({
                status: 'success',
                data: {
                    user: newPerson.rows[0]
                }
            })
        } catch (error) {
            if (error.code === '23505') {
                return next(ApiError.badRequest('A user with such data already exists.'))
            }
            next(error)
        }
    }

    async getUsers(req, res, next) {
        try {
            const users = await db.query(`SELECT * FROM person`)
            res.status(200).json({
                status: 'success',
                results: users.rows.length,
                data: {
                    users: users.rows
                }
            })
        } catch (error) {
            next(error)
        }
    }

    async getOneUser(req, res, next) {
        try {
            const id = req.params.id
            const user = await db.query(`SELECT * FROM person WHERE id=$1`, [id])
            if (user.rows.length === 0) {
                return next(ApiError.notFound('User not found'))
            }
            res.status(200).json({
                status: 'success',
                data: {
                  user: user.rows[0]
                }
              })
        } catch (error) {
            next(error)
        }
    }
    
}

module.exports = new UserController()
