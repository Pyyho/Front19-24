#!/bin/bash

echo "========================================="
echo "Тестирование балансировки нагрузки Nginx"
echo "========================================="
echo ""

# Цвета для вывода
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Тест 1: Обычные запросы через Nginx
echo -e "${BLUE}📡 Тест 1: Обычные запросы через Nginx (порт 80)${NC}"
for i in {1..6}; do
    echo -e "${YELLOW}Запрос $i:${NC}"
    curl -s http://localhost/ | jq '.instance, .port'
    echo ""
    sleep 0.5
done

echo ""
echo -e "${BLUE}📡 Тест 2: Health check через Nginx${NC}"
curl -s http://localhost/health | jq '.'

echo ""
echo -e "${BLUE}📡 Тест 3: Проверка отказоустойчивости - останавливаем backend1${NC}"
echo "Нажмите Enter, чтобы остановить backend1 на порту 3000..."
read

echo -e "${YELLOW}Отправляем 6 запросов после остановки backend1:${NC}"
for i in {1..6}; do
    echo -e "${YELLOW}Запрос $i:${NC}"
    curl -s http://localhost/ | jq '.instance'
    sleep 0.5
done

echo ""
echo -e "${BLUE}📡 Тест 4: Тестирование HAProxy (порт 8080)${NC}"
for i in {1..6}; do
    echo -e "${YELLOW}Запрос $i через HAProxy:${NC}"
    curl -s http://localhost:8080/ | jq '.instance'
    sleep 0.5
done

echo ""
echo -e "${GREEN}✅ Тестирование завершено!${NC}"