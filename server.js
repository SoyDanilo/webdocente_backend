// ====================================================================================
// SERVIDOR EXPRESS - CodeMentor Chat API
// ------------------------------------------------------------------------------------
// Servidor backend que expone un endpoint POST /api/chat para el chat de IA.
// Recibe un mensaje del usuario, lo envía a OpenAI y streamea la respuesta
// usando Server-Sent Events (SSE) para una experiencia tipo ChatGPT.
// ====================================================================================

// ---- IMPORTS ----
const express = require('express');       // Framework web para Node.js
const cors = require('cors');             // Middleware para permitir peticiones cross-origin
const dotenv = require('dotenv');         // Carga variables de entorno desde .env
const OpenAI = require('openai');         // SDK oficial de OpenAI

// ---- CONFIGURACIÓN INICIAL ----
dotenv.config();                          // Carga las variables del archivo .env

const app = express();                    // Crea la aplicación Express
const PORT = process.env.PORT || 3000;    // Puerto del servidor (default: 3000)

// ---- MIDDLEWARES ----
app.use(cors({
    origin: 'https://webdocenteconchatbot.netlify.app'
}));                           // Habilita CORS para que el frontend pueda consultar la API
app.use(express.json());                  // Habilita el parseo de JSON en el body de las peticiones

// ---- CLIENTE OPENAI ----
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,   // API key desde .env
});

// ---- ENDPOINT PRINCIPAL: POST /api/chat ----
// Recibe un mensaje del usuario y devuelve una respuesta en streaming desde OpenAI.
// Body esperado: { "message": "Texto de la pregunta del usuario" }
// Respuesta: Server-Sent Events (SSE) con fragmentos de texto.
app.post('/api/chat', async (req, res) => {
    const { message } = req.body;         // Extrae el mensaje del body de la petición

    // ---- VALIDACIÓN ----
    if (!message || typeof message !== 'string' || message.trim().length === 0) {
        return res.status(400).json({
            error: 'El campo "message" es requerido y debe ser un texto válido.'
        });
    }

    // ---- IMPORTANTE: Verificar API Key ----
    if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === 'sk-tu-api-key-aqui') {
        return res.status(500).json({
            error: 'La API Key de OpenAI no está configurada. Revisá el archivo .env'
        });
    }

    try {
        // ---- CONFIGURAR HEADERS SSE (Server-Sent Events) ----
        // Estos headers permiten que el navegador reciba datos en streaming.
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');  // Evita buffering en Nginx
        res.flushHeaders();  // Fuerza el envío inmediato de los headers (importante para SSE)

        // ---- LLAMADA A OPENAI CON STREAMING ----
        // Usamos stream: true para recibir tokens uno por uno.
        const stream = await openai.chat.completions.create({
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            // gpt-4o-mini: Rápido, económico y buena calidad para un chat simple.
            messages: [
                {
                    role: 'system',
                    content: 'Sos un asistente virtual útil y amable. Respondé preguntas de forma ' +
                             'clara, concisa y en español. Si no sabés la respuesta, decilo honestamente.'
                },
                {
                    role: 'user',
                    content: message
                }
            ],
            stream: true,                      // Habilita el streaming
            max_tokens: 500,                   // Límite de tokens en la respuesta
            temperature: 0.7,                  // Creatividad del modelo (0 = preciso, 1 = creativo)
        });

        // ---- STREAMING DE LA RESPUESTA ----
        // Iteramos sobre cada fragmento (chunk) que OpenAI envía.
        for await (const chunk of stream) {
            // chunk.choices[0]?.delta?.content: El texto del fragmento actual.
            // Cada fragmento contiene un pedacito de la respuesta completa.
            const content = chunk.choices[0]?.delta?.content || '';

            if (content) {
                // Enviamos el fragmento al frontend usando formato SSE:
                // "data: <json>\n\n" es el formato estándar de Server-Sent Events.
                res.write(`data: ${JSON.stringify({ content })}\n\n`);
            }
        }

        // ---- SEÑAL DE FINALIZACIÓN ----
        // Enviamos un marcador [DONE] para que el frontend sepa que terminó.
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();  // Cerramos la conexión

    } catch (error) {
        // ---- MANEJO DE ERRORES ----
        console.error('Error en la llamada a OpenAI:', error.message);

        // Determinamos si el error es de API key inválida
        if (error.status === 401) {
            res.write(`data: ${JSON.stringify({ error: 'Error de autenticación. Revisá tu API Key de OpenAI.' })}\n\n`);
        } else if (error.status === 429) {
            res.write(`data: ${JSON.stringify({ error: 'Demasiadas solicitudes. Esperá un momento y volvé a intentar.' })}\n\n`);
        } else {
            res.write(`data: ${JSON.stringify({ error: 'Error del servidor. Intentalo de nuevo más tarde.' })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
    }
});

// ---- ENDPOINT DE SALUD (Health Check) ----
// Permite verificar que el servidor está funcionando correctamente.
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        message: 'CodeMentor Chat API funcionando correctamente 🚀',
        model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
        hasApiKey: !!process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'sk-tu-api-key-aqui'
    });
});

// ---- INICIAR EL SERVIDOR ----
app.listen(PORT, () => {
    console.log(`\n🚀 CodeMentor Chat API funcionando en http://localhost:${PORT}`);
    console.log(`📝 Endpoint: POST http://localhost:${PORT}/api/chat`);
    console.log(`❤️  Health:   GET http://localhost:${PORT}/api/health`);
    console.log(`\n⚠️  IMPORTANTE: Configurá tu API Key de OpenAI en el archivo .env`);
    console.log(`   Copiá .env.example a .env y pegá tu API key:\n`);
    console.log(`   OPENAI_API_KEY=sk-tu-api-key-real-aqui\n`);
});
