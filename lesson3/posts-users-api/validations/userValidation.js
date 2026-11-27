const Joi = require('joi')

const createUserSchema = Joi.object({
  body: Joi.object({
    name: Joi.string() 
      .min(1)
      .max(255)
      .pattern(/^[a-zA-Zа-яА-ЯёЁ\s\-]+$/)
      .required()
      .messages({
        'string.pattern.base': 'The name can only contain letters, spaces and hyphens.',
        'any.required': 'Name is required'
      }),
    surname: Joi.string()
      .min(1)
      .max(255)
      .pattern(/^[a-zA-Zа-яА-ЯёЁ\s\-]+$/)
      .required()
      .messages({
        'string.pattern.base': 'The last name can only contain letters, spaces and hyphens.',
        'any.required': 'Last name is required'
      })
  })
})

const getUserSchema = Joi.object({
  params: Joi.object({
    id: Joi.number()
      .integer()
      .positive()
      .required()
      .messages({
        'number.base': 'ID must be a number',
        'number.positive': 'ID must be a positive number'
      })
  })
})

module.exports = {
  createUserSchema,
  getUserSchema
}