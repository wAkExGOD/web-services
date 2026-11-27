require('express-async-errors')
const express = require('express')
const helmet = require('helmet')
const userRouter = require('./routes/user.routes')
const postRouter = require('./routes/post.routes')
const errorMiddleware = require('./middleware/errorMiddleware')

const PORT = process.env.PORT || 8080

const app = express()

app.use(helmet())
app.use(express.json({ limit: '10kb' }))

app.use('/api', userRouter)
app.use('/api', postRouter) 

app.all('*', (req, res) => {
    res.status(404).json({
      status: 'fail',
      message: `Not found ${req.originalUrl} on this server`
    })
})

app.use(errorMiddleware)

app.listen(PORT, () => console.log(`Server started on port ${PORT}`)) 