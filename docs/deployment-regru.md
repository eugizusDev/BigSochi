# Деплой BigSochi на REG.RU

Пошаговый runbook: от заказа сервера в REG.RU до работающего сайта на своём домене с HTTPS,
бэкапами и обновлениями. Общий prod-контур (Yandex Cloud, managed Postgres, CI) описан в
[deployment.md](deployment.md); здесь — вариант «один облачный сервер REG.RU, всё в Docker».

> **Статус проверки (2026-12-13).** Prod-контур `infra/docker-compose.prod.yml` поднят целиком
> на локальном Docker с `DOMAIN=localhost` во внутренней сети без выхода в интернет: все страницы,
> `/api/health`, `/api/health/deep` (БД + маршрутизация), тайлы (`206`), шрифты карты (`200`),
> редирект HTTP→HTTPS, восстановление дампа под нестандартным пользователем БД, засев графа
> GraphHopper из архива и `backup.sh` — проверены. **Не проверено** на реальном сервере REG.RU:
> выпуск сертификата Let's Encrypt для вашего домена, доступность Docker Hub / npm / Maven с
> сервера, endpoint S3 REG.RU и сборка web-образа с prod-значениями `NEXT_PUBLIC_*`. Процедура
> восстановления из раздела 9 (`DROP SCHEMA` + заливка) и правки после ревью (healthcheck
> postgres по TCP, PATH для cron в `backup.sh`, шаг deep health в `deploy.yml`) прошли только
> статическую проверку — прогоните их на сервере до того, как на них положиться.

---

## 0. Что разворачиваем

```
                     Интернет
                        |  :80 (ACME + редирект)   :443 (HTTPS)
                  +-----v------+
                  |   caddy    |  сети edge (выход наружу для ACME) + internal
                  +--+------+--+
  /tiles/* (префикс  |      |  всё остальное
  срезан), /fonts/*  |      |
              +------v--+ +-v--------+
              |  tiles  | |   web    |  Next.js 15
              |  nginx  | +--+----+--+
              +---------+    |    |
                     +-------v+  +v------------+
                     |postgres|  | graphhopper |
                     |PostGIS |  | маршруты    |
                     +--------+  +-------------+
  Все сервисы, кроме caddy, — только в сети internal (internal: true, без интернета).
  migrate — одноразовый контейнер миграций (стартует перед web)
  pipeline — ETL по требованию (профиль etl, по умолчанию не запускается)
```

Данные уже лежат в репозитории и подхватываются автоматически при первом старте:

| Что                                                                    | Файл в репозитории                       | Как попадает в контур                                                                   |
| ---------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------- |
| Каталог (2 598 мест, 119 маршрутов, 13 статей, 16 застройщиков, 27 ЖК) | `infra/db/dumps/bigsochi.sql.gz`         | `02-restore-dump.sh` при первом старте пустого тома `pgdata`                            |
| Граф маршрутизации + кеш высот                                         | `infra/data/graphhopper/gh-cache.tar.gz` | `entrypoint.sh` GraphHopper распаковывает в пустой том `gh-cache` — без скачивания SRTM |
| OSM-срез Сочи                                                          | `infra/data/osm/sochi.osm.pbf`           | bind-mount в GraphHopper                                                                |
| Векторные тайлы и шрифты                                               | `services/tiles/data/`                   | bind-mount в tiles (read-only)                                                          |

**Почему не виртуальный хостинг REG.RU.** Shared-хостинг не даёт Docker и root, на нём нельзя
держать PostGIS, JVM (GraphHopper) и долгоживущий Node-сервер. Нужен **облачный сервер (VPS)**.

---

## 1. Что заказать в REG.RU

### Облачный сервер

| Ресурс | Минимум          | Рекомендуется    | Почему                                                                                                                                                                     |
| ------ | ---------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| vCPU   | 2                | 4                | сборка Next.js на сервере упирается в CPU                                                                                                                                  |
| RAM    | 4 ГБ + swap 4 ГБ | 8 ГБ             | в простое контур занимает ~0,4 ГБ (замер: GraphHopper 212 МиБ, web 85, Postgres 65, Caddy 14, tiles 8), но лимиты контейнеров в сумме 3,8 ГБ, а сборка web требует ~2,5 ГБ |
| Диск   | 40 ГБ SSD/NVMe   | 60 ГБ            | образы ~2,6 ГБ + кеш сборки Docker несколько ГБ + логи + бэкапы                                                                                                            |
| ОС     | Ubuntu 24.04 LTS | Ubuntu 24.04 LTS | либо готовый образ «Docker» из маркетплейса REG.RU (Ubuntu с предустановленным Docker)                                                                                     |
| IP     | публичный IPv4   | публичный IPv4   | нужен для A-записи и ACME                                                                                                                                                  |

Дополнительно стоит подключить **резервное копирование/снапшоты сервера** в панели REG.RU
(второй слой защиты поверх `backup.sh`, см. раздел 9) и **объектное хранилище S3** REG.RU для
внешней копии дампов.

152-ФЗ: сервер и хранилище бэкапов должны физически находиться в РФ. Площадки REG.RU — российские;
при заказе проверьте выбранную локацию в панели.

### Домен

Домен можно купить в REG.RU или держать у другого регистратора — нужна только A-запись на IP
сервера. Про выбор зоны (`.ru` или нет) — раздел 3 «TLS».

---

## 2. DNS

В панели REG.RU: **Домены → ваш домен → DNS-серверы и управление зоной**. Если домен
обслуживается DNS-серверами REG.RU, добавьте записи:

| Тип | Имя   | Значение   | TTL                              |
| --- | ----- | ---------- | -------------------------------- |
| A   | `@`   | IP сервера | 300 на время запуска, потом 3600 |
| A   | `www` | IP сервера | (если нужен www)                 |

Проверка с любой машины (до продолжения дождитесь, пока вернётся IP сервера):

```bash
dig +short bigsochi.ru A
```

Caddyfile обслуживает ровно один хост — значение `DOMAIN`. Если нужен ещё и `www`, добавьте в
`infra/caddy/Caddyfile` отдельный блок с редиректом на основной домен; канонический адрес для
SEO задаёт `SITE_URL`.

---

## 3. TLS

Caddy сам получает и продлевает сертификат по ACME (Let's Encrypt, запасной — ZeroSSL). Для
этого порт 80 должен быть открыт, а A-запись — указывать на сервер **до первого запуска**.

### Ситуация с доменами `.ru` (проверено на 2026-12-13)

- Let's Encrypt **не блокирует зону `.ru` целиком**. Соглашение v1.7 (4 июня 2026) с санкционной
  формулировкой, которое в прессе пересказывали как запрет `.ru/.su`, 6 июля 2026 заменено на
  v1.8; по заявлению LE оно «не меняет, где и кому выдаются сертификаты».
- LE **отказывает отдельным доменам**, которые связывает с организациями из санкционных списков
  США: ошибка `forbidden by policy` / `rejectedIdentifier`. Бывают ложные срабатывания, отказ может
  прийти и при продлении.
- ZeroSSL (Sectigo) для `.ru` не выпускает, поэтому запасной ACME-провайдер Caddy такой домен не спасёт.
- Сертификаты НУЦ Минцифры (Госуслуги) не доверяются Chrome/Firefox/Safari — для публичного сайта не подходят.

### Варианты

1. **Автоматически (по умолчанию).** Оставьте `CADDY_TLS_DIRECTIVE=` пустым. Работает для
   большинства доменов, включая `.ru`. После запуска проверьте логи (раздел 7).
2. **Ручной сертификат**, если LE отказал. Купите DV-сертификат в REG.RU (раздел «SSL-сертификаты»,
   например GlobalSign DomainSSL/AlphaSSL; для `.ru/.рф` GlobalSign делает дополнительную проверку
   на фишинг — закладывайте время). Затем на сервере:

   ```bash
   cd /opt/bigsochi
   # fullchain.pem = сертификат + промежуточные (в этом порядке), privkey.pem = ключ
   cp ~/fullchain.pem ~/privkey.pem certs/
   chmod 600 certs/privkey.pem
   # в .env.production:
   #   CADDY_TLS_DIRECTIVE="tls /etc/caddy/certs/fullchain.pem /etc/caddy/certs/privkey.pem"
   docker compose -f infra/docker-compose.prod.yml up -d caddy
   ```

   С 15 марта 2026 публичные сертификаты живут не больше 200 дней, и ручной сертификат никто не
   продлит за вас — поставьте напоминание о перевыпуске за 2–3 недели до окончания. При
   перевыпуске замените файлы в `certs/` и выполните
   `docker compose -f infra/docker-compose.prod.yml restart caddy`: Caddy читает файлы при
   загрузке конфигурации, а `up -d` без изменений в конфиге контейнер не пересоздаёт.

3. **Домен не в зоне `.ru`** (`.com`, `.io` …), направленный на тот же российский сервер.

> Caddyfile отдаёт `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`.
> Это обязывает **все поддомены** работать по HTTPS. Не отправляйте домен в HSTS preload list,
> пока не уверены, что так будет всегда — исключение оттуда занимает месяцы.

---

## 4. Подготовка сервера

Выполняется один раз, по SSH от root (или пользователя с sudo), которого выдала панель REG.RU.

### 4.1. Пользователь и SSH

У `deploy` не будет пароля: администрирование (apt, snap, ufw, `/etc`) делайте от root, а
`deploy` нужен только для git и docker.

```bash
apt update && apt -y upgrade
adduser --disabled-password --gecos "" deploy
mkdir -p /home/deploy/.ssh
# Ваш публичный ключ: скопируйте ключи root, если сервер заказан с SSH-ключом,
# иначе вставьте строку из ~/.ssh/id_ed25519.pub вашей машины.
cp ~/.ssh/authorized_keys /home/deploy/.ssh/ 2>/dev/null \
  || echo "ssh-ed25519 AAAA... you@laptop" > /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
```

**Стоп.** В новом окне терминала проверьте `ssh deploy@<IP>`, а если root тоже будет входить
по ключу — и `ssh root@<IP>`. Если сервер заказан только с паролем root, сначала добавьте свой
ключ и root (`/root/.ssh/authorized_keys`). Только после успешного входа по ключу выключайте
пароли — иначе вернуть доступ можно будет лишь через консоль в панели REG.RU:

```bash
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config
systemctl reload ssh
sshd -T | grep -i passwordauthentication   # должно быть "no"
```

Если `sshd -T` всё ещё показывает `yes`, значение переопределяет файл в
`/etc/ssh/sshd_config.d/` (на образах с cloud-init это обычно `50-cloud-init.conf`) —
исправьте его там.

### 4.2. Файрвол

```bash
ufw allow from <ВАШ_IP> to any port 22 proto tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

Docker публикует порты в обход ufw. В prod-compose наружу опубликованы только 80 и 443 (Caddy);
Postgres (5432) и GraphHopper (8989) доступны только во внутренней сети. **Не добавляйте `ports:`
этим сервисам.** Если в панели REG.RU есть облачный файрвол, продублируйте те же правила там.

SSH, открытый только с вашего IP, закрывает дорогу и GitHub-раннерам: если будете включать
деплой через GitHub Actions (раздел 8), нужен self-hosted runner или отдельное правило — решите
это до включения CI.

### 4.3. Docker

Если выбран образ «Docker» из маркетплейса — Docker уже установлен, проверьте версии. Иначе:

```bash
curl -fsSL https://get.docker.com | sh
# если download.docker.com недоступен — пакеты из зеркала Ubuntu:
#   apt install -y docker.io docker-compose-v2
usermod -aG docker deploy
docker --version && docker compose version     # нужен Compose v2
```

Ротация логов и (при необходимости) зеркала Docker Hub — **до** запуска контейнеров:

```bash
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "25m", "max-file": "4", "compress": "true" },
  "live-restore": true
}
EOF
systemctl restart docker
```

Docker Hub с мая 2024 работает из РФ нестабильно. Если `docker pull postgis/postgis:16-3.4`
падает с `403` или таймаутом, добавьте в `daemon.json` ключ
`"registry-mirrors": ["https://mirror.gcr.io", "https://dockerhub1.beget.com"]` (сторонние
публичные зеркала, доступность проверяйте на момент деплоя) и перезапустите Docker.

### 4.4. Swap (обязательно при 4 ГБ RAM)

```bash
fallocate -l 4G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### 4.5. Каталоги

```bash
mkdir -p /opt/bigsochi /var/backups/bigsochi /var/log/bigsochi
chown deploy:deploy /opt/bigsochi /var/backups/bigsochi /var/log/bigsochi
```

---

## 5. Код и конфигурация

Дальше всё — под пользователем `deploy`.

```bash
git clone https://github.com/eugizusDev/BigSochi.git /opt/bigsochi
cd /opt/bigsochi
cp .env.production.example .env.production
chmod 600 .env.production
ln -s ../.env.production infra/.env     # ОБЯЗАТЕЛЬНО, см. ниже
mkdir -p certs                          # пусто, если сертификат автоматический
```

**Зачем симлинк `infra/.env`.** `env_file` передаёт переменные только внутрь контейнеров. А
подстановки `${...}` в compose-файле (пароль Postgres, `NEXT_PUBLIC_*` для сборки web) compose
берёт из `.env` в каталоге compose-файла, то есть из `infra/`. Без ссылки они становятся
пустыми строками: Postgres не инициализируется, а в бандл зашивается пустой адрес тайлов.
Теперь это не тихая ошибка: compose остановится с сообщением
`required variable ... is missing a value: link infra/.env to ../.env.production`.

### Заполнение `.env.production`

Секреты генерируйте так (hex-строки не содержат `$`, `/`, `+`, которые ломают разбор):

```bash
openssl rand -hex 32
```

| Переменная                      | Значение                                              | Примечание                                                                |
| ------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------- |
| `DOMAIN`                        | `bigsochi.ru`                                         | без схемы                                                                 |
| `ACME_EMAIL`                    | реальный адрес                                        | сюда приходят уведомления об истечении сертификата                        |
| `SITE_URL`                      | `https://bigsochi.ru`                                 | **со схемой**. Без неё каждая страница отдаёт 500                         |
| `CADDY_TLS_DIRECTIVE`           | пусто                                                 | или строка для ручного сертификата (раздел 3)                             |
| `POSTGRES_USER` / `POSTGRES_DB` | `bigsochi` / `bigsochi`                               | любые; применяются только при первом старте пустого тома                  |
| `POSTGRES_PASSWORD`             | `openssl rand -hex 32`                                |                                                                           |
| `DATABASE_URL`                  | `postgres://bigsochi:<пароль>@postgres:5432/bigsochi` | хост — имя сервиса `postgres`; логин/пароль/БД совпадают со строками выше |
| `GRAPHHOPPER_URL`               | `http://graphhopper:8989`                             | не менять                                                                 |
| `NEXT_PUBLIC_TILES_URL`         | `https://bigsochi.ru/tiles/sochi.pmtiles`             | зашивается при **сборке** web                                             |
| `NEXT_PUBLIC_MAP_STYLE_URL`     | `https://bigsochi.ru/map/style.json`                  | зашивается при **сборке** web                                             |
| `ADMIN_PASSWORD`                | `openssl rand -hex 16`                                | без него `/admin` закрыт                                                  |
| `AUTH_SECRET`                   | `openssl rand -hex 32`                                | ключ подписи cookie админки                                               |
| `HEALTH_TOKEN`                  | `openssl rand -hex 24`                                | без него `/api/health/deep` открыт всем                                   |
| `BACKUP_SOURCE`                 | `compose`                                             | дамп через контейнер postgres                                             |
| `BACKUP_DIR`                    | `/var/backups/bigsochi`                               |                                                                           |
| `S3_ENDPOINT` / `S3_BUCKET`     | из панели S3 REG.RU                                   | пусто = только локальные дампы                                            |
| `BACKUP_CIPHER_PASS`            | `openssl rand -hex 48`                                | **храните копию вне сервера** — без неё бэкапы не расшифровать            |
| `FLAG_*`                        | `false`                                               | Phase 0                                                                   |

Проверка конфигурации (пустой вывод — всё в порядке):

```bash
docker compose -f infra/docker-compose.prod.yml config -q
```

---

## 6. Первый запуск

```bash
cd /opt/bigsochi
docker compose -f infra/docker-compose.prod.yml build
docker compose -f infra/docker-compose.prod.yml up -d
docker compose -f infra/docker-compose.prod.yml ps
```

`build` занимает 5–20 минут и требует с сервера доступ к Docker Hub, `registry.npmjs.org`,
Maven Central (jar GraphHopper) и зеркалам apt. Это единственный этап, которому нужен интернет:
в рантайме все сервисы, кроме Caddy, сидят в сети без выхода наружу.

Что происходит при `up -d` (порядок задают `depends_on`):

1. **postgres** на пустом томе создаёт БД и восстанавливает дамп. Дамп не привязан к роли,
   поэтому подходит любой `POSTGRES_USER`.
2. **migrate** применяет миграции. На свежем дампе все 7 будут `skip`, код выхода 0. Web не
   стартует, пока migrate не завершится успешно.
3. **graphhopper** распаковывает `gh-cache.tar.gz` в пустой том (`seeding graph cache` в логе)
   и загружает граф примерно за 10 секунд, без скачивания высот.
4. **tiles** отдаёт `services/tiles/data`, **web** поднимается, когда БД и миграции готовы.
5. **caddy** ждёт, пока web и tiles станут `healthy`, и получает сертификат.

Ожидаемое состояние через 1–2 минуты:

```
SERVICE       STATUS
caddy         Up
graphhopper   Up (healthy)
migrate       Exited (0)
postgres      Up (healthy)
tiles         Up (healthy)
web           Up (healthy)
```

---

## 7. Проверка

```bash
D=bigsochi.ru
for p in / /plan /places /routes /api/health /admin/login; do
  printf '%-14s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' https://$D$p)"
done                                                              # везде 200
curl -s -r 0-1023 -o /dev/null -w '%{http_code}\n' https://$D/tiles/sochi.pmtiles               # 206
curl -s -o /dev/null -w '%{http_code}\n' "https://$D/fonts/Klokantech%20Noto%20Sans%20Regular/0-255.pbf"  # 200
curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' http://$D/                          # 308 -> https://...

# Зависимости web (БД + маршрутизация), изнутри сети:
cd /opt/bigsochi && set -a && . ./.env.production && set +a
docker compose -f infra/docker-compose.prod.yml exec -T web node -e \
  "fetch('http://127.0.0.1:3000/api/health/deep',{headers:{authorization:'Bearer '+process.env.HEALTH_TOKEN}}).then(async r=>console.log(r.status, await r.text()))"
# 200 {"status":"ok","checks":{"db":"up","routing":"up"}}

# Каталог на месте:
docker compose -f infra/docker-compose.prod.yml exec -T postgres \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select count(*) from poi;"   # 2598

# Сертификат:
docker compose -f infra/docker-compose.prod.yml logs caddy | grep -iE "certificate obtained|error"
```

В браузере: на `/plan` карта отрисовывается **с подписями** (если подписей нет — сломан маршрут
`/fonts`), вход в `/admin/login` работает с `ADMIN_PASSWORD`.

---

## 8. Обновление и откат

### Обновление

```bash
cd /opt/bigsochi
git pull --ff-only origin main
docker compose -f infra/docker-compose.prod.yml build
docker compose -f infra/docker-compose.prod.yml up -d --remove-orphans
```

Миграции выполняются автоматически перед web. Перед деплоем со схемными изменениями сделайте
бэкап (раздел 9): миграции только вперёд. После изменения `NEXT_PUBLIC_*` нужна пересборка
(`build web`), простого перезапуска мало.

### Откат

```bash
git log --oneline -5
git checkout <предыдущий-sha>
docker compose -f infra/docker-compose.prod.yml build
docker compose -f infra/docker-compose.prod.yml up -d --remove-orphans
```

Если откатываемый релиз уже применил необратимую миграцию, единственный безопасный путь —
восстановление из бэкапа, сделанного до неё.

### CI (по желанию)

Шаблон деплоя через GitHub Actions лежит в [docs/workflows/deploy.yml](workflows/deploy.yml).
Он вызывает тот же compose-файл из `/opt/bigsochi`, а интерполяцию даёт симлинк `infra/.env`.
Шаг deep health проверяет зависимости через `node`: в образе web нет `curl`. Этот шаблон в
GitHub не запускался — первый прогон смотрите вживую. Чтобы включить:

1. Решите вопрос доступа раннера по SSH (раздел 4.2).
2. Скопируйте `docs/workflows/*.yml` в `.github/workflows/`. Для push нужен токен с правом `workflow`.
3. Добавьте secrets: `DEPLOY_SSH_KEY`, `DEPLOY_SSH_KNOWN_HOSTS` (`ssh-keyscan -H <IP>`),
   `DEPLOY_VM_HOST`, `DEPLOY_VM_USER=deploy`, `HEALTH_TOKEN` (то же значение, что на сервере).
4. Создайте Environment `production` с обязательным ревьюером.

---

## 9. Бэкапы

До появления пользовательских данных каталог восстанавливается из дампа в репозитории. Но
админские правки, статьи из админки и будущие пользовательские таблицы есть **только в томе
`pgdata`**. На одном сервере `backup.sh` — единственная копия, поэтому настройте его в день запуска.

### Ежедневный дамп

`BACKUP_SOURCE=compose` снимает дамп через `docker compose exec` внутри контейнера postgres:
порт БД наружу не открыт, а `pg_dump` на хосте не нужен. Дамп сжимается и, если задан
`BACKUP_CIPHER_PASS`, шифруется AES-256.

```bash
crontab -e      # под deploy
0 3 * * * cd /opt/bigsochi && set -a && . ./.env.production && set +a && infra/scripts/backup.sh >> /var/log/bigsochi/backup.log 2>&1
```

Ручной прогон для проверки:

```bash
cd /opt/bigsochi && set -a && . ./.env.production && set +a && infra/scripts/backup.sh
ls -la /var/backups/bigsochi/
```

### Внешняя копия в S3 REG.RU

1. В панели REG.RU создайте бакет в объектном хранилище S3 и ключ доступа.
2. Endpoint возьмите со страницы бакета в панели и запишите в `S3_ENDPOINT`, имя бакета — в `S3_BUCKET`.
3. Установите AWS CLI **от root**: `snap install aws-cli --classic`. Скрипт сам добавляет
   `/snap/bin` и `/usr/local/bin` в PATH, поэтому cron его найдёт.
4. Под `deploy` выполните `aws configure`: ключи из панели, регион — как указано там. Ключи
   лягут в `~/.aws/credentials`.
5. Проверьте под `deploy`: `aws --endpoint-url "$S3_ENDPOINT" s3 ls "s3://$S3_BUCKET"`.

Если загрузка падает с ошибками контрольной суммы (`XAmzContentSHA256Mismatch`,
`InvalidArgument ... checksum`), значит хранилище не понимает проверки целостности, которые
AWS CLI 2.23+ включает по умолчанию. Добавьте в `~/.aws/config` пользователя deploy, в
секцию `[default]`, строки `request_checksum_calculation = when_required` и
`response_checksum_validation = when_required`.

Если `S3_BUCKET` задан, а AWS CLI нет или загрузка не удалась, скрипт завершится с ошибкой:
cron не отрапортует «успех» без внешней копии. Ротация локальных дампов к этому моменту уже
выполнена, так что сбой S3 не забьёт диск. Хранилище должно быть в РФ (152-ФЗ).

### Восстановление

Дамп создаётся без `--clean`, поэтому заливать его можно только в пустую схему. Процедура
**заменяет** текущие данные целиком: сначала убедитесь, что выбран нужный файл.

```bash
cd /opt/bigsochi && set -a && . ./.env.production && set +a
C="docker compose -f infra/docker-compose.prod.yml"
F=/var/backups/bigsochi/bigsochi_<дата>.sql.gz.enc

$C stop caddy web                       # никто не пишет в БД во время восстановления
$C exec -T postgres psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
# Поток без временного файла; расширения postgis/pg_trgm дамп создаёт сам.
printf '%s' "$BACKUP_CIPHER_PASS" \
  | openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in "$F" -pass stdin \
  | gunzip \
  | $C exec -T postgres psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" > /dev/null
$C up -d                                # migrate догонит схему, затем стартуют web и caddy
```

Для незашифрованного дампа (`.sql.gz`) уберите строки `printf` и `openssl` и передайте файл
сразу в `gunzip -c "$F"`.

Раз в месяц проверяйте восстановление на временном контейнере (процедура в шапке
`infra/scripts/backup.sh`). Бэкап, который ни разу не восстанавливали, бэкапом не считается.

---

## 10. Эксплуатация и диагностика

```bash
C="docker compose -f infra/docker-compose.prod.yml"
$C ps                                  # состояние
$C logs -f --tail=100 web              # логи сервиса
docker inspect bigsochi-prod-web-1 --format '{{json .State.Health}}'   # почему unhealthy
docker stats --no-stream               # память
df -h && docker system df              # диск; чистка: docker system prune -f
```

| Симптом                                                             | Причина                                                                                                 | Что делать                                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `required variable ... link infra/.env to ../.env.production`       | нет симлинка                                                                                            | `ln -s ../.env.production infra/.env`                                                                        |
| Все страницы 500, API отвечает                                      | не задан или неверен `SITE_URL`                                                                         | задать со схемой, `up -d web`                                                                                |
| Caddy в статусе `Created`, не стартует                              | web или tiles не `healthy`                                                                              | `docker inspect ... .State.Health` у этого сервиса                                                           |
| Карта пустая                                                        | `/tiles/sochi.pmtiles` не отдаёт 206                                                                    | проверить маршрут в Caddyfile и наличие `services/tiles/data/sochi.pmtiles`                                  |
| Карта без подписей                                                  | `/fonts/...` уходит в Next.js                                                                           | маршрут `handle /fonts/*` в Caddyfile                                                                        |
| `forbidden by policy` в логах Caddy                                 | LE отказал домену                                                                                       | ручной сертификат (раздел 3)                                                                                 |
| migrate `exit 1`                                                    | ошибка SQL или неверный `DATABASE_URL`                                                                  | `$C logs migrate`                                                                                            |
| GraphHopper перезапускается, в логе `UnknownHostException: srtm...` | том `gh-cache` не засеян (остался частично заполненным после сбоя) и граф строится заново без интернета | `$C rm -sf graphhopper && docker volume rm bigsochi-prod_gh-cache && $C up -d` — том пересоздаётся из архива |
| `docker pull` → 403 или таймаут                                     | ограничения Docker Hub                                                                                  | `registry-mirrors` (раздел 4.3)                                                                              |
| OOM, контейнеры перезапускаются                                     | мало RAM                                                                                                | `docker stats`, swap, сервер на 8 ГБ                                                                         |
| Изменил `NEXT_PUBLIC_*`, ничего не поменялось                       | значения зашиты при сборке                                                                              | `$C build web && $C up -d web`                                                                               |

ETL (pipeline) в рантайме не нужен: каталог приходит в дампе, поэтому сервис стоит за профилем
`etl` и сам не запускается. Во внутренней сети у него нет интернета, так что пересев данных
делайте на машине с доступом в сеть и обновляйте дамп в репозитории.

---

## 11. 152-ФЗ — кратко

- Сервер, том `pgdata`, локальные дампы и S3-хранилище — только в РФ (площадки REG.RU).
- Во внешние LLM-API уходит только обезличенный JSON с местами, без персональных данных
  (подробно — [compliance-152fz.md](compliance-152fz.md)).
- `.env.production`, `certs/` и `infra/.env` в git не попадают (`.gitignore`).

---

## 12. Чек-лист перед открытием

- [ ] A-запись указывает на сервер, `dig` возвращает его IP
- [ ] `.env.production` заполнен, `chmod 600`, симлинк `infra/.env` на месте, `config -q` проходит без вывода
- [ ] Все сервисы `healthy`, migrate `Exited (0)`
- [ ] Все проверки раздела 7 зелёные, сертификат выпущен и доверенный
- [ ] Карта с подписями, маршрут строится
- [ ] Вход в `/admin` работает, пароль сохранён в менеджере паролей
- [ ] `backup.sh` прогнан вручную, cron настроен, копия `BACKUP_CIPHER_PASS` хранится вне сервера
- [ ] Включены снапшоты сервера в панели REG.RU
- [ ] Для ручного сертификата — напоминание о перевыпуске

---

## Источники внешних фактов (проверено 2026-12-13)

- Let's Encrypt, соглашение v1.8: [community.letsencrypt.org](https://community.letsencrypt.org/t/updating-the-let-s-encrypt-subscriber-agreement-to-v1-8/248355)
- Позиция LE об отказах для отдельных `.ru`-доменов: [тред max.ru](https://community.letsencrypt.org/t/why-issue-certificate-for-max-ru-forbidden-by-policy/248143)
- Облачные серверы и образ Docker REG.RU: [reg.cloud/apps/docker](https://reg.cloud/apps/docker)
- SSL-сертификаты в REG.RU и проверка GlobalSign для `.ru/.рф`: [reg.ru/ssl-certificate](https://www.reg.ru/ssl-certificate/GlobalSign/)
- Docker Hub из РФ и зеркала: [Хабр](https://habr.com/ru/articles/818565/), [Beget](https://beget.com/ru/kb/how-to/vps/kak-obojti-blokirovku-docker-hub)
