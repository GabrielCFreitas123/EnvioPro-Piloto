PRAGMA foreign_keys = ON;
CREATE TABLE contato (
 id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 setor TEXT NOT NULL CHECK (setor IN ('Agro','Veículos','Imóveis','Outros','A classificar')),
 consentiu INTEGER NOT NULL CHECK (consentiu IN (0,1)),
 bloqueio TEXT CHECK (bloqueio IN ('descadastro','falha_permanente'))
);
CREATE TABLE campanha (
 id INTEGER PRIMARY KEY, nome TEXT NOT NULL, setor TEXT NOT NULL,
 revisada INTEGER NOT NULL DEFAULT 0 CHECK (revisada IN (0,1))
);
CREATE TABLE tentativa (
 campanha_id INTEGER NOT NULL REFERENCES campanha(id),
 contato_id INTEGER NOT NULL REFERENCES contato(id),
 PRIMARY KEY (campanha_id, contato_id)
);
CREATE TABLE evento (
 chave TEXT PRIMARY KEY, campanha_id INTEGER, contato_id INTEGER,
 tipo TEXT NOT NULL CHECK (tipo IN ('resposta','automatica','descadastro','falha_permanente')),
 FOREIGN KEY (campanha_id, contato_id) REFERENCES tentativa(campanha_id, contato_id)
);
CREATE TABLE retorno (
 campanha_id INTEGER NOT NULL, contato_id INTEGER NOT NULL,
 PRIMARY KEY (campanha_id, contato_id),
 FOREIGN KEY (campanha_id, contato_id) REFERENCES tentativa(campanha_id, contato_id)
);
