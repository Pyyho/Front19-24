const express = require('express');
const mongoose = require('mongoose');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(express.json());

// Подключение к MongoDB
mongoose.connect(process.env.MONGODB_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
})
.then(() => console.log('Connected to MongoDB'))
.catch(err => console.error('MongoDB connection error:', err));

// Определение схемы User
const userSchema = new mongoose.Schema({
    first_name: {
        type: String,
        required: [true, 'First name is required'],
        trim: true,
        minlength: 1,
        maxlength: 100
    },
    last_name: {
        type: String,
        required: [true, 'Last name is required'],
        trim: true,
        minlength: 1,
        maxlength: 100
    },
    age: {
        type: Number,
        required: [true, 'Age is required'],
        min: 0,
        max: 150
    },
    created_at: {
        type: Date,
        default: Date.now
    },
    updated_at: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: {
        createdAt: 'created_at',
        updatedAt: 'updated_at'
    },
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Индекс для оптимизации поиска
userSchema.index({ first_name: 1, last_name: 1 });
userSchema.index({ age: -1 });

// Middleware для обновления updated_at
userSchema.pre('findOneAndUpdate', function(next) {
    this.set({ updated_at: new Date() });
    next();
});

const User = mongoose.model('User', userSchema);

// ========== CRUD Операции ==========

// 1. POST /api/users - Создание пользователя
app.post('/api/users', async (req, res) => {
    try {
        const { first_name, last_name, age } = req.body;
        
        if (!first_name || !last_name || !age) {
            return res.status(400).json({ 
                error: 'Missing required fields: first_name, last_name, age' 
            });
        }
        
        const user = new User({
            first_name,
            last_name,
            age
        });
        
        await user.save();
        res.status(201).json(user);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 2. GET /api/users - Получение всех пользователей
app.get('/api/users', async (req, res) => {
    try {
        const users = await User.find()
            .sort({ created_at: -1 })
            .select('-__v');
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3. GET /api/users/:id - Получение конкретного пользователя
app.get('/api/users/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid user ID format' });
        }
        
        const user = await User.findById(req.params.id).select('-__v');
        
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
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid user ID format' });
        }
        
        const { first_name, last_name, age } = req.body;
        
        const updateData = {};
        if (first_name !== undefined) updateData.first_name = first_name;
        if (last_name !== undefined) updateData.last_name = last_name;
        if (age !== undefined) updateData.age = age;
        updateData.updated_at = new Date();
        
        const user = await User.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true, runValidators: true }
        ).select('-__v');
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json(user);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// 5. DELETE /api/users/:id - Удаление пользователя
app.delete('/api/users/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid user ID format' });
        }
        
        const user = await User.findByIdAndDelete(req.params.id);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        res.json({ message: 'User deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Дополнительный эндпоинт: поиск по возрасту
app.get('/api/users/age/:min/:max', async (req, res) => {
    try {
        const minAge = parseInt(req.params.min);
        const maxAge = parseInt(req.params.max);
        
        const users = await User.find({
            age: { $gte: minAge, $lte: maxAge }
        }).sort({ age: 1 });
        
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Запуск сервера
app.listen(process.env.PORT || 3000, () => {
    console.log(`Server running on http://localhost:${process.env.PORT || 3000}`);
});