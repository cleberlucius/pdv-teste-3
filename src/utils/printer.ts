
export interface PrintTicketData {
  flavor: string;
  orderId: string | number;
  paymentMethod: string;
  timestamp: string;
}

export const printTickets = (tickets: PrintTicketData[]) => {
  const printWindow = window.open('', '_blank', 'width=300,height=600');
  if (!printWindow) {
    alert('Por favor, permita popups para imprimir as fichas.');
    return;
  }

  const logoUrl = 'https://storage.googleapis.com/biblioteca_imagens/SevenDwarf/SD_SVG.svg';

  let content = `
    <html>
      <head>
        <style>
          @page { margin: 0; }
          body { 
            font-family: 'Courier New', Courier, monospace; 
            margin: 0; 
            padding: 10px; 
            width: 58mm; /* Standard narrow thermal paper */
            text-align: center;
            color: #000;
          }
          .ticket {
            padding: 10px 0;
            border-bottom: 1px dashed #000;
            page-break-after: always;
          }
          .logo {
            width: 80px;
            margin-bottom: 10px;
          }
          .flavor {
            font-size: 22px;
            font-weight: bold;
            text-transform: uppercase;
            margin: 5px 0;
            white-space: nowrap;
            overflow: hidden;
            display: block;
            width: 100%;
          }
          .details {
            font-size: 11px;
            margin: 3px 0;
          }
          .footer {
            font-size: 8px;
            text-transform: uppercase;
            margin-top: 10px;
            font-weight: bold;
          }
          .last-line {
            font-size: 10px;
            margin-top: 5px;
            font-style: italic;
            text-transform: uppercase;
            font-weight: bold;
          }
        </style>
      </head>
      <body>
  `;

  tickets.forEach(ticket => {
    content += `
      <div class="ticket">
        <img src="${logoUrl}" class="logo" />
        <div class="flavor">${ticket.flavor}</div>
        <div class="details">ID: ${ticket.orderId}</div>
        <div class="details">${ticket.paymentMethod}</div>
        <div class="details">${ticket.timestamp}</div>
        
        <div class="footer">
          VÁLIDO APENAS NA DATA DE EMISSÃO DURANTE O EVENTO.
        </div>
        <div class="last-line">
          CHOPP SEVEN DWARFS A VERDADEIRA DELICIA GELADA
        </div>
      </div>
    `;
  });

  content += `
        <script>
          window.onload = () => {
            // Auto-adjust font size for flavor names
            document.querySelectorAll('.flavor').forEach(el => {
              const maxWidth = el.offsetWidth;
              let fontSize = 22;
              
              // Create a temporary span to measure text width
              const span = document.createElement('span');
              span.style.visibility = 'hidden';
              span.style.whiteSpace = 'nowrap';
              span.style.fontWeight = 'bold';
              span.style.textTransform = 'uppercase';
              span.style.fontFamily = 'Courier New, Courier, monospace';
              span.innerText = el.innerText;
              document.body.appendChild(span);

              span.style.fontSize = fontSize + 'px';
              
              while (span.offsetWidth > maxWidth && fontSize > 8) {
                fontSize -= 0.5;
                span.style.fontSize = fontSize + 'px';
              }
              
              el.style.fontSize = fontSize + 'px';
              document.body.removeChild(span);
            });

            window.print();
            setTimeout(() => window.close(), 500);
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.write(content);
  printWindow.document.close();
};
