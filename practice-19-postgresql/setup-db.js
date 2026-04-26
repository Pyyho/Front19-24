// setup-db.js
const { Sequelize, DataTypes } = require('sequelize');
require('dotenv').config();

const setupDatabase = async () => {
    // Подключение к default базе postgres для создания новой БД
    const adminSequelize = new Sequelize('postgres', process.env.DB_USER, process.env.DB_PASSWORD, {
        host: process.env.DB_HOST,
        port: process.env.DB_PORT,
        dialect: 'postgres',
        logging: false
    });

    try {
        // Проверяем существование базы данных
        const [results] = await adminSequelize.query(
            `SELECT 1 FROM pg_database WHERE datname = '${process.env.DB_NAME}'`
        );

        if (results.length === 0) {
            // Создаем базу данных
            await adminSequelize.query(`CREATE DATABASE ${process.env.DB_NAME}`);
            console.log(`Database ${process.env.DB_NAME} created successfully`);
        } else {
            console.log(`Database ${process.env.DB_NAME} already exists`);
        }

        await adminSequelize.close();

        // Подключаемся к созданной БД и создаем таблицы
        const sequelize = new Sequelize(process.env.DB_NAME, process.env.DB_USER, process.env.DB_PASSWORD, {
            host: process.env.DB_HOST,
            port: process.env.DB_PORT,
            dialect: 'postgres',
            logging: false
        });

        // Определяем модель User
        const User = sequelize.define('User', {
            id: {
                type: DataTypes.INTEGER,
                autoIncrement: true,
                primaryKey: true
            },
            first_name: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            last_name: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            age: {
                type: DataTypes.INTEGER,
                allowNull: false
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
            timestamps: false
        });

        // Создаем таблицу
        await sequelize.sync({ force: false });
        console.log('Table "users" created/verified successfully');

        // Добавляем тестовые данные
        const count = await User.count();
        if (count === 0) {
            await User.bulkCreate([
                { first_name: 'Иван', last_name: 'Петров', age: 25 },
                { first_name: 'Мария', last_name: 'Сидорова', age: 30 },
                { first_name: 'Алексей', last_name: 'Иванов', age: 22 }
            ]);
            console.log('Test data inserted');
        }

        await sequelize.close();
        console.log('Database setup completed successfully!');

    } catch (error) {
        console.error('Setup error:', error.message);
    }
};

setupDatabase();