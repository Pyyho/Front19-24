// setup-mongo.js
const mongoose = require('mongoose');
require('dotenv').config();

const setupMongoDB = async () => {
    try {
        // Подключение к MongoDB
        await mongoose.connect(process.env.MONGODB_URI, {
            useNewUrlParser: true,
            useUnifiedTopology: true
        });
        
        console.log('Connected to MongoDB');

        // Определение схемы
        const userSchema = new mongoose.Schema({
            first_name: { type: String, required: true },
            last_name: { type: String, required: true },
            age: { type: Number, required: true },
            created_at: { type: Date, default: Date.now },
            updated_at: { type: Date, default: Date.now }
        });

        const User = mongoose.model('User', userSchema);

        // Создание индексов
        await User.collection.createIndex({ first_name: 1, last_name: 1 });
        await User.collection.createIndex({ age: -1 });
        console.log('Indexes created');

        // Проверка наличия данных
        const count = await User.countDocuments();
        
        if (count === 0) {
            // Добавление тестовых данных
            await User.insertMany([
                { first_name: 'Иван', last_name: 'Петров', age: 25 },
                { first_name: 'Мария', last_name: 'Сидорова', age: 30 },
                { first_name: 'Алексей', last_name: 'Иванов', age: 22 },
                { first_name: 'Екатерина', last_name: 'Кузнецова', age: 28 },
                { first_name: 'Дмитрий', last_name: 'Соколов', age: 35 }
            ]);
            console.log('Test data inserted (5 users)');
        } else {
            console.log(`Database already has ${count} users`);
        }

        // Вывод статистики
        const stats = await User.aggregate([
            {
                $group: {
                    _id: null,
                    averageAge: { $avg: '$age' },
                    minAge: { $min: '$age' },
                    maxAge: { $max: '$age' },
                    totalUsers: { $sum: 1 }
                }
            }
        ]);
        
        console.log('Database statistics:', stats[0]);

        await mongoose.disconnect();
        console.log('MongoDB setup completed successfully!');

    } catch (error) {
        console.error('Setup error:', error.message);
        process.exit(1);
    }
};

setupMongoDB();