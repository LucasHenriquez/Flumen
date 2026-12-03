<div align="center">

  <img src="public/media/logo-flumen.png" alt="Logotipo de FLUMEN" width="140" />

  # FLUMEN
  ### Sistema de Aforo Hidráulico y Gestión de Turnos de Riego

  Plataforma integral para la optimización hídrica, cubicación de canales abiertos y referencia transparente de pagos agrícolas.

  [![Angular](https://img.shields.io/badge/Angular-21-DD0031?style=for-the-badge&logo=angular&logoColor=white)](https://angular.dev/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Node.js](https://img.shields.io/badge/Node.js-24_LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
  [![Express.js](https://img.shields.io/badge/Express.js-Backend-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
  [![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
  [![Sass](https://img.shields.io/badge/Sass-SCSS-CC6699?style=for-the-badge&logo=sass&logoColor=white)](https://sass-lang.com/)

</div>

---

## 📌 Tabla de Contenidos

- [Descripción General](#-descripción-general)
- [Funcionalidades Principales](#-funcionalidades-principales)
- [Arquitectura y Stack Tecnológico](#-arquitectura-y-stack-tecnológico)
- [Estructura del Repositorio](#-estructura-del-repositorio)
- [Puesta en Marcha en Local](#-puesta-en-marcha-en-local)
- [Despliegue y Pruebas](#-despliegue-y-pruebas)

---

## 📖 Descripción General

**FLUMEN** es una plataforma web para planificar turnos de riego en canales y comunidades agrícolas. Estima el caudal con la **ecuación de Manning** y clasifica el régimen de flujo con el **número de Froude**. Con esas estimaciones, calcula la duración del turno y una referencia de su costo.

1. **Duración estimada del turno.** Horas y minutos calculados según el caudal modelado y el volumen de riego ($m^3$).
2. **Referencia de cobro transparente:** Liquidación económica estimada ($ CLP) basada en la tarifa comunitaria o municipal.

---

## ⚡ Funcionalidades Principales

* **Cálculo Hidráulico Instantáneo:** Obtención automática de área mojada ($A$), perímetro ($P$), radio hidráulico ($R_h$), velocidad ($V$) y caudal ($Q$).
* **Diagnóstico de régimen.** Clasifica el flujo estimado como subcrítico, crítico o supercrítico según el número de Froude.
* **Simulador de turnos.** Permite ajustar el predio, el cultivo y las características del canal, y comparar dos escenarios.
* **Plano de riego.** Dibuja un predio rectangular a escala y muestra la posición de las canaletas en metros. Las curvas de relieve son ilustrativas.
* **Pronóstico agrícola.** Muestra el clima por comuna y permite aplicar un ajuste estimado al turno simulado.
* **Ventanilla de Cobro de Referencia:** Emisión de resúmenes de pago claros para el regante antes de acudir a la administración.

---

## 🏗 Arquitectura y Stack Tecnológico

El proyecto está diseñado bajo una arquitectura desacoplada en tres capas (Cliente - Servidor - Base de Datos):

| Componente | Tecnología | Propósito |
| :--- | :--- | :--- |
| **Frontend Web** | **Angular** (TypeScript) | Aplicación SPA modular con componentes standalone y diseño reactivo. |
| **Estilos** | **SCSS** | Identidad visual agrícola, variables personalizadas y animaciones optimizadas. |
| **Backend API** | **Node.js + Express.js** | API REST para cuentas y turnos de riego. |
| **Base de Datos** | **MongoDB / Mongoose** | Almacenamiento de cuentas y turnos de riego. |
| **Hosting Frontend** | **Hostinger** | Servidor de archivos estáticos con configuración `.htaccess`. |

---

## 📂 Estructura del Repositorio

```text
Flumen/
├── public/                 # Recursos multimedia estáticos
│   └── videos/             # Video corporativo en bucle del Hero
├── src/
│   ├── app/
│   │   ├── components/     # Componentes compartidos (Navbar, Footer)
│   │   ├── pages/          # Vistas principales de la aplicación
│   │   │   ├── landing/    # Landing page con simulación en tiempo real
│   │   │   ├── dashboard/  # Ventanilla de aforo y cálculo de turnos
│   │   │   ├── login/      # Acceso de usuarios
│   │   │   └── register/   # Creación de cuentas y registro de regantes
│   │   ├── services/       # Conexión HTTP con el Backend
│   │   ├── app.routes.ts   # Definición de rutas
│   │   └── app.config.ts   # Configuración de proveedores (HttpClient, etc.)
│   └── styles.scss         # Paleta de colores e interfaces globales
├── server/                 # API REST (Node.js, Express, MongoDB)
├── angular.json            # Configuración de compilación de Angular
└── package.json            # Dependencias del proyecto
```

## 🚀 Puesta en marcha en local

Usa Node.js 24 LTS y una instancia MongoDB local o de Atlas.

1. Instala las dependencias con `npm ci` y `npm ci --prefix server`.
2. Usa la configuración existente del servidor en `server/.env`.
3. Inicia la API con `npm start --prefix server`. Usa el puerto 3000 o ajusta el destino de `proxy.conf.json` si cambias `PORT`.
4. En otra terminal, ejecuta `npm start` y abre `http://localhost:4200`. Crea una cuenta, inicia sesión y entra al panel de riego.

La agenda, los avisos y las preferencias del perfil se gestionan en el panel. El historial muestra los turnos que devuelve la API.

## 🧪 Despliegue y pruebas

- `npm run build` genera el frontend en `dist/flumen-app/browser`.
- En producción, publica esos archivos como una aplicación de página única y configura el servidor web para reenviar `/api` a Express. Las demás rutas de la aplicación deben servir `index.html`.
- `npm test -- --watch=false` ejecuta las pruebas de Angular.
