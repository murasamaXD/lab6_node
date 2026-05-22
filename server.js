const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const sequelize = require('./config/database');
const User = require('./models/User');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const swaggerUi = require('swagger-ui-express');
const swaggerJsdoc = require('swagger-jsdoc');

const app = express();
const SECRET_KEY = "kpi_secret_key_2026";
const REFRESH_SECRET_KEY = "REFRESH_SECRET_KEY"; 
const PORT = process.env.PORT || 3000;

app.use(passport.initialize());
app.use(express.json());

// === НАЛАШТУВАННЯ SWAGGER ===
const swaggerOptions = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'KPI Auth & User Management API',
      version: '1.0.0',
      description: 'Документація підсумкового проєкту REST API з MySQL (Лабораторна №6)',
    },
    servers: [
      {
        url: `http://localhost:${PORT}`,
        description: 'Локальний сервер розробки',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Введіть ваш Access Token у форматі: Bearer <token>'
        }
      }
    }
  },
  apis: ['./server.js'], 
};

const swaggerSpec = swaggerJsdoc(swaggerOptions);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// === GOOGLE OAUTH STRATEGY ===
passport.use(new GoogleStrategy({
    clientID: "195396709767-f40oghte9oj2oo11mofs86q7ai6si20u.apps.googleusercontent.com",
    clientSecret: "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",
    callbackURL: "http://localhost:3000/auth/google/callback"
  },
  async (accessToken, refreshToken, profile, done) => {
    try {
      const email = profile.emails[0].value;
      let user = await User.findOne({ where: { email } });

      if (!user) {
        user = await User.create({
          name: profile.displayName,
          email: email,
          password: "google_account_no_password", 
          isVerified: true 
        });
      }
      return done(null, user);
    } catch (err) {
      return done(err, null);
    }
  }
));

// === MIDDLEWARES ===
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, 
  max: 5, 
  message: { message: "Забагато спроб входу, спробуйте через 15 хвилин" }
});

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ message: "Немає токена" });

  try {
    const decoded = jwt.verify(token, SECRET_KEY);
    req.user = decoded;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Невірний токен" });
  }
};

// === МАРШРУТИ ТА ЇХ ДОКУМЕНТАЦІЯ SWAGGER ===

/**
 * @swagger
 * /register:
 *   post:
 *     summary: Реєстрація нового користувача
 *     tags: [Автентифікація]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - password
 *               - confirmPassword
 *             properties:
 *               name:
 *                 type: string
 *                 example: Yehor Zubenko
 *               email:
 *                 type: string
 *                 example: egorsz2006@gmail.com
 *               password:
 *                 type: string
 *                 example: blablabla
 *               confirmPassword:
 *                 type: string
 *                 example: blablabla
 *     responses:
 *       201:
 *         description: Користувача успішно створено.
 *       400:
 *         description: Помилка валідації.
 */
app.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, confirmPassword } = req.body;
    if (!name || !email || !password || password !== confirmPassword) {
      return res.status(400).json({ message: "Помилка валідації" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const vToken = crypto.randomBytes(32).toString('hex');

    await User.create({ 
      name, 
      email, 
      password: hashedPassword,
      verificationToken: vToken 
    });

    res.status(201).json({ 
      message: "Зареєстровано. Підтвердіть пошту за посиланням нижче!", 
      verificationLink: `http://localhost:${PORT}/verify/${vToken}` 
    });
  } catch (e) { next(e); }
});

/**
 * @swagger
 * /login:
 *   post:
 *     summary: Авторизація користувача (Вхід)
 *     tags: [Автентифікація]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 example: egorsz2006@gmail.com
 *               password:
 *                 type: string
 *                 example: blablabla
 *     responses:
 *       200:
 *         description: Успішний вхід. Повертає токени.
 *       400:
 *         description: Невірні дані.
 *       403:
 *         description: Пошта не підтверджена.
 */
app.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ where: { email } });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ message: "Невірні дані" });
    }

    if (!user.isVerified) {
      return res.status(403).json({ message: "Будь ласка, спочатку підтвердіть свою пошту." });
    }

    const accessToken = jwt.sign({ id: user.id }, SECRET_KEY, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: user.id }, REFRESH_SECRET_KEY, { expiresIn: '7d' });
    
    user.refreshToken = refreshToken;
    await user.save();
    
    res.json({ accessToken, refreshToken });
  } catch (e) { next(e); }
});

/**
 * @swagger
 * /verify/{token}:
 *   get:
 *     summary: Підтвердження реєстрації
 *     tags: [Автентифікація]
 *     parameters:
 *       - in: path
 *         name: token
 *         required: true
 *         schema:
 *           type: string
 *         description: Унікальний токен
 *     responses:
 *       200:
 *         description: Акаунт активовано.
 *       400:
 *         description: Невалідний токен.
 */
app.get('/verify/:token', async (req, res, next) => {
  try {
    const { token } = req.params;
    const user = await User.findOne({ where: { verificationToken: token } });

    if (!user) return res.status(400).json({ message: "Невалідний токен підтвердження" });

    user.isVerified = true;
    user.verificationToken = null;
    await user.save();

    res.json({ message: "Пошту успішно підтверджено! Тепер ви можете увійти." });
  } catch (e) { next(e); }
});

/**
 * @swagger
 * /token:
 *   post:
 *     summary: Оновлення Access токена
 *     tags: [Автентифікація]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - token
 *             properties:
 *               token:
 *                 type: string
 *     responses:
 *       200:
 *         description: Новий токен.
 *       403:
 *         description: Невалідний refresh токен.
 */
app.post('/token', async (req, res, next) => {
  const { token } = req.body; 
  if (!token) return res.status(401).json({ message: "Токен відсутній" });

  try {
    const user = await User.findOne({ where: { refreshToken: token } });
    if (!user) return res.status(403).json({ message: "Невалідний refresh токен" });

    jwt.verify(token, REFRESH_SECRET_KEY, (err, decoded) => {
      if (err) return res.status(403).json({ message: "Токен прострочений" });
      const accessToken = jwt.sign({ id: user.id }, SECRET_KEY, { expiresIn: '15m' });
      res.json({ accessToken });
    });
  } catch (e) { next(e); }
});

/**
 * @swagger
 * /profile:
 *   get:
 *     summary: Отримання профілю
 *     tags: [Профіль Користувача]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Успішно.
 *       401:
 *         description: Неавторизовано.
 *   put:
 *     summary: Оновлення даних профілю
 *     tags: [Профіль Користувача]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               email:
 *                 type: string
 *     responses:
 *       200:
 *         description: Оновлено.
 *       401:
 *         description: Неавторизовано.
 *   delete:
 *     summary: Видалення акаунта
 *     tags: [Профіль Користувача]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       204:
 *         description: Видалено.
 *       401:
 *         description: Неавторизовано.
 */
app.get('/profile', authenticateToken, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: { exclude: ['password'] }
    });
    if (!user) return res.status(404).json({ message: "Користувача не знайдено" });
    res.json({ message: "Доступ дозволено", user }); 
  } catch (e) { next(e); }
});

app.put('/profile', authenticateToken, async (req, res, next) => {
  try {
    const { name, email } = req.body;
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: "Користувача не знайдено" });

    if (name) user.name = name;
    if (email) user.email = email;

    await user.save();
    res.json({ message: "Профіль оновлено успішно", user }); 
  } catch (e) { next(e); }
});

app.delete('/profile', authenticateToken, async (req, res, next) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ message: "Користувача не знайдено" });
    await user.destroy();
    res.status(204).send(); 
  } catch (e) { next(e); }
});

/**
 * @swagger
 * /logout:
 *   post:
 *     summary: Вихід із системи
 *     tags: [Автентифікація]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Вихід успішний.
 */
app.post('/logout', authenticateToken, (req, res) => {
  res.json({ message: "Вихід виконано успішно." });
});

// === СОЦІАЛЬНИЙ ВХІД GOOGLE OAUTH ===
app.get('/auth/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

app.get('/auth/google/callback', 
  passport.authenticate('google', { session: false }),
  async (req, res) => {
    const accessToken = jwt.sign({ id: req.user.id }, SECRET_KEY, { expiresIn: '15m' });
    const refreshToken = jwt.sign({ id: req.user.id }, REFRESH_SECRET_KEY, { expiresIn: '7d' });

    req.user.refreshToken = refreshToken;
    await req.user.save();

    res.json({ message: "Успішний вхід через Google", accessToken, refreshToken });
  }
);

// === ОБРОБКА ПОМИЛОК І СИНХРОНІЗАЦІЯ БД ===
app.use((err, req, res, next) => {
  const errorLog = `${new Date().toISOString()} - ${err.stack}\n---\n`;
  fs.appendFileSync('error.log', errorLog); 
  res.status(500).json({ message: "Внутрішня помилка сервера (записано в лог)" });
});

const start = async () => {
  try {
    //await sequelize.sync({ alter: true }); 
    app.listen(PORT, () => console.log(`Сервер синхронізовано та запущено на порту ${PORT}`));   
  } catch (e) { console.error(e); }
};

start();