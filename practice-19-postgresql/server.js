const express = require('express');
const { Sequelize, DataTypes } = require('sequelize');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(express.json());

// Подключение к PostgreSQL
const sequelize = new Sequelize(
    process.env.DB_NAME,
    process.env.DB_USER,
    process.env.DB_PASSWORD,
    {
        host: process.env.DB_HOST,
        port: process.env.DB_PORT,
        dialect: 'postgres',
        logging: false
    }
);

// Определение модели User
const User = sequelize.define('User', {
    id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },
    first_name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
            notEmpty: true
        }
    },
    last_name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        validate: {
            notEmpty: true
        }
    },
    age: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            min: 0,
            max: 150
        }
    },
    created_at: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW
    },
    updated_at: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW
    }
}, {
    tableName: 'users',
    timestamps: false,
    hooks: {
        beforeUpdate: (user) => {
            user.updated_at = new Date();
        }
    }
});

// Синхронизация базы данных
sequelize.sync({ alter: true })
    .then(() => console.log('Database synchronized'))
    .catch(err => console.error('Sync error:', err));

// ========== CRUD Операции ==========

// 1. POST /api/users - Создание пользователя
app.post('/api/users', async (req, res) => {
    try {
        const { first_name, last_name, age } = req.body;
        
        if (!first_name || !last_name || !age) {
            return res.status(400).json({ error: 'Missing required fields: first_name, last_name, age' });
        }
        
        const user = await User.create({
            first_name,
            last_name,
            age,
            created_at: new Date(),
            updated_at: new Date()
        });
        
        res.status(201).json(user);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 2. GET /api/users - Получение всех пользователей
app.get('/api/users', async (req, res) => {
    try {
        const users = await User.findAll({
            order: [['created_at', 'DESC']]
        });
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. GET /api/users/:id - Получение конкретного пользователя
app.get('/api/users/:id', async (req, res) => {
    try {
        const user = await User.findByPk(req.params.id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json(user);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 4. PATCH /api/users/:id - Обновление пользователя
app.patch('/api/users/:id', async (req, res) => {
    try {
        const { first_name, last_name, age } = req.body;
        
        const user = await User.findByPk(req.params.id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        await user.update({
            first_name: first_name || user.first_name,
            last_name: last_name || user.last_name,
            age: age || user.age,
            updated_at: new Date()
        });
        
        res.json(user);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 5. DELETE /api/users/:id - Удаление пользователя
app.delete('/api/users/:id', async (req, res) => {
    try {
        const user = await User.findByPk(req.params.id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        await user.destroy();
        res.json({ message: 'User deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Запуск сервера
app.listen(process.env.PORT || 3000, () => {
    console.log(`Server running on http://localhost:${process.env.PORT || 3000}`);
});