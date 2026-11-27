const ApiError = require('./ApiError')

const handlePostgresError = (err) => { 
  let message = 'Database error'
  
  switch (err.code) {
    case '23505':
      message = 'An element with this data already exists.'
      break
    case '23503':
      message = 'Data integrity violation'
      break
    case '23502':
      message = 'Required field is not filled in'
      break
    case '22P02':
      message = 'Invalid data format'
      break
    case '42703':
      message = 'Non-existent field'
      break
    default:
      message = err.message
  }
  
  return new ApiError(400, message)
}

const handleJoiError = (err) => {
  const message = `Incorrect data: ${err.message}`
  return new ApiError(400, message)
}

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500
  err.status = err.status || 'error'
  
  let error = { ...err }
  error.message = err.message
  
  if (process.env.NODE_ENV === 'development') {
    console.error('ERROR:', err)
  }
  
  if (err.code && err.code.startsWith('23')) {
    error = handlePostgresError(err)
  }
  
  if (err.isJoi) {
    error = handleJoiError(err)
  }
  
  res.status(error.statusCode).json({
    status: error.status,
    message: error.message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  })
}