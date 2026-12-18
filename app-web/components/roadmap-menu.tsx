'use client';

import { Route } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import roadmap from '@/lib/roadmap.json';

export function RoadmapMenu() {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="outline" className="roadmap-trigger" />}
      >
        <Route size={17} aria-hidden="true" />
        Roadmap
      </DialogTrigger>
      <DialogContent
        className="review-dialog roadmap-dialog"
        showCloseButton={false}
      >
        <div className="roadmap-intro">
          <p className="roadmap-kicker">NOTAS DO PROJETO</p>
          <DialogTitle>Roadmap do EnvioPro</DialogTitle>
          <DialogDescription>
            Veja as entregas e as próximas ideias. Fechar esta janela não apaga
            o que você está editando.
          </DialogDescription>
        </div>
        <div className="roadmap-sections">
          {roadmap.map((section, i) => (
            <section
              className="roadmap-group"
              data-stage={section.id}
              key={section.id}
            >
              <h3>
                <span aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                {section.label}
              </h3>
              <ul>
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <DialogClose
          render={<Button variant="outline" className="roadmap-close" />}
        >
          Voltar ao editor
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
