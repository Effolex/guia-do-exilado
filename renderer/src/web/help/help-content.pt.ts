import type { HelpSection } from './help-types';

export const HELP_PT: HelpSection[] = [
  {
    id: 'inicio',
    icon: 'compass',
    title: 'Primeiros passos',
    short: 'Ligar o app ao jogo.',
    intro: 'O Guia do Exilado é uma ferramenta auxiliar para Path of Exile 2. Aqui, vamos aprender como utilizar tudo o que ele oferece.',
    blocks: [
      { t: 'h', text: 'Conectar ao jogo' },
      {
        t: 'p',
        text: 'O app acompanha o jogo pelo **arquivo de log** (o Client.txt), que o próprio PoE2 grava. Ele encontra esse arquivo sozinho nas instalações da Steam, da GGG e da Epic.',
      },
      {
        t: 'steps',
        items: [
          'Abra o Guia do Exilado e depois o jogo.',
          'Entre com um personagem. O rodapé do app passa a mostrar **Acompanhando o jogo**, com o nome, a classe e o nível do personagem.',
          'Se o rodapé avisar que o log não foi encontrado, escolha o arquivo Client.txt em **Configurações → Integrações**.',
        ],
      },
      { t: 'demo', demo: 'status', caption: 'Rodapé com o jogo conectado: personagem, nível e cronômetro da campanha.' },
      { t: 'h', text: 'Modo de tela' },
      {
        t: 'p',
        text: 'Os painéis por cima do jogo só aparecem com o PoE2 em **janela** ou **tela cheia sem bordas**. Em tela cheia exclusiva, o Windows não deixa nenhuma janela ficar por cima.',
      },
      { t: 'h', text: 'Idioma do app e idioma do jogo' },
      {
        t: 'list',
        items: [
          '**Idioma do aplicativo**: português ou inglês. Vale para menus, botões e explicações.',
          '**Idioma do jogo**: inglês (padrão) ou português. Vale para tudo o que é do jogo: itens, moedas, gemas, modificadores, áreas e chefes.',
        ],
      },
      { t: 'tip', text: 'Escolha o mesmo idioma do seu cliente do PoE2. As buscas de regex e a leitura dos itens dependem dele.' },
      { t: 'goto', label: 'Abrir Configurações → Geral e interface', route: '/configuracoes?s=interface' },
      { t: 'h', text: 'Abrir o app durante a partida' },
      {
        t: 'p',
        text: 'Com o jogo em primeiro plano, **segure** [[hk:guideHold]]. O Guia aparece por cima do jogo, sem pausar. Um toque rápido na tecla continua funcionando normalmente no jogo. Se preferir uma tecla para só apertar, escolha uma em **Abrir o Guia**, em **Comece aqui → Atalhos**. Ao clicar de volta no jogo, o Guia some.',
      },
      { t: 'h', text: 'Fechar e atualizar' },
      {
        t: 'list',
        items: [
          'O **X** da janela só esconde o app. Para fechar de vez, use **Sair** no ícone da bandeja, ao lado do relógio do Windows.',
          'Quando sai uma versão nova, o rodapé mostra o aviso com o botão **Atualizar agora**. O mesmo botão fica em **Configurações → Versão**.',
          'Configurações, buscas salvas, builds e notas continuam depois de atualizar.',
        ],
      },
    ],
  },
  {
    id: 'campanha',
    icon: 'map',
    title: 'Campanha',
    short: 'Os atos passo a passo.',
    intro: 'A aba Campanha acompanha sua progressão pelos atos. O guia avança sozinho lendo o log do jogo: não é preciso clicar em nada.',
    blocks: [
      { t: 'h', text: 'Progressão' },
      {
        t: 'list',
        items: [
          '**À esquerda**, a rota do ato, área por área. As setas ao lado do nome trocam de ato e o **i** mostra a legenda dos ícones (chefe, recompensa, cidade, waypoint).',
          '**À direita**, o **objetivo atual**, o bônus permanente que dá para pegar ali e o próximo destino.',
          '**Embaixo**, a faixa de progresso de cada ato e o cronômetro.',
          '**Voltar** e **Próxima etapa** ajustam o guia à mão quando for preciso.',
        ],
      },
      { t: 'h', text: 'Como o guia avança' },
      {
        t: 'list',
        items: [
          'Ao entrar na área de destino da etapa, o guia passa para a próxima.',
          'Quem pula etapas não precisa voltar: ao entrar numa área mais à frente, o guia se acerta.',
          'Morrer ou voltar ao checkpoint não conta como avanço.',
          'Conteúdo opcional (chefes extras, baús) aparece junto da etapa, sem desviar a rota.',
        ],
      },
      { t: 'h', text: 'Layouts da área' },
      {
        t: 'p',
        text: 'No objetivo atual, **Ver layouts da área** mostra os desenhos possíveis do mapa. Clique no desenho igual ao seu minimapa: o Guia lembra a escolha. No jogo, o mesmo painel abre por cima da tela com [[hk:zoneLayouts]].',
      },
      { t: 'h', text: 'Recompensas' },
      {
        t: 'p',
        text: 'Lista de todos os bônus permanentes da campanha (pontos passivos, Spirit, resistências, vida e outros), na ordem dos atos. Os filtros **Deveria ter pego** e **Ainda vou pegar** mostram o que ficou para trás e o que vem pela frente. A lista segue a etapa atual sozinha.',
      },
      { t: 'h', text: 'Desempenho e cronômetro' },
      {
        t: 'p',
        text: 'A visão **Desempenho** mostra o tempo de cada ato, o recorde, a diferença e as mortes da run. Em **Exportar** você salva tudo numa planilha, copia um resumo pronto para colar no Discord ou salva um arquivo de dados. O cronômetro pausa sozinho quando o jogo perde o foco, quando o personagem fica parado e na tela de login. As regras ficam em **Configurações → Campanha**.',
      },
      { t: 'h', text: 'HUD' },
      {
        t: 'p',
        text: 'A etapa atual também aparece por cima do jogo, num painel pequeno chamado **HUD**. O clique atravessa o painel: só os botões pegam o mouse. Dá para arrastar pela imagem do ato e fechar no X.',
      },
      { t: 'demo', demo: 'hud', caption: 'HUD no Ato 2: chefe da área, bônus permanente, próximo destino, tempos e nível (em vermelho quando abaixo do nível da área).' },
      { t: 'goto', label: 'Abrir a Campanha', route: '/campanha' },
    ],
  },
  {
    id: 'regex',
    icon: 'search',
    title: 'Regex',
    short: 'Monte, copie e cole no jogo.',
    intro: 'A ferramenta de Regex facilita a busca por equipamentos e modificadores dentro do jogo. É especialmente útil durante a campanha, quando você precisa procurar armas melhores, equipamentos com resistências ou botas com velocidade de movimento nos vendedores.',
    blocks: [
      {
        t: 'p',
        text: 'Você não precisa entender de Regex para usar a ferramenta. Basta selecionar o que está procurando e o Guia do Exilado monta a busca automaticamente.',
      },
      {
        t: 'p',
        text: 'Para utilizar uma busca, copie o Regex gerado, abra o vendedor ou o baú no jogo e pressione [[k:Ctrl+F]] seguido de [[k:Ctrl+V]]. O contador de caracteres ajuda a respeitar o limite de 250 caracteres do jogo.',
      },
      { t: 'h', text: 'Vendedor' },
      { t: 'p', text: 'No alto ficam as categorias (Vendedor, Mapas, Tablets, Relics e Bases de itens) e, ao lado, duas telas:' },
      {
        t: 'list',
        items: [
          '**Criar busca**: escolha o que você quer encontrar. O painel **Sua busca** mostra o que foi marcado, o Regex pronto e os botões para copiar e salvar.',
          '**Minhas buscas**: todas as suas buscas separadas por categoria. Clique em uma para copiar. A lupa mostra o que ela procura, a estrela coloca a busca no menu rápido ([[hk:regexMenu]]) e os três pontinhos têm **Editar**, **Renomear** e **Excluir**. Embaixo ficam as **Buscas prontas** do vendedor, para a campanha.',
        ],
      },
      { t: 'h', text: 'Tablets, Relics e Bases de itens' },
      {
        t: 'p',
        text: 'Escolha o tipo, a raridade e os modificadores. Um clique marca **Quero**, o segundo marca **Não quero** e o terceiro desmarca. Em **Precisa ter** você escolhe se o item precisa ter todos, pelo menos alguns ou qualquer um dos modificadores.',
      },
      {
        t: 'p',
        text: 'A mesma busca serve para o baú e para o trade: **Copiar** leva para o jogo e **Trade** abre o site com as mesmas escolhas.',
      },
      { t: 'h', text: 'Menu rápido' },
      {
        t: 'p',
        text: 'Para facilitar o uso durante a campanha, o Guia do Exilado conta com um menu rápido que permite acessar suas buscas favoritas sem precisar sair do jogo.',
      },
      {
        t: 'p',
        text: 'Com o vendedor ou o baú aberto, pressione [[hk:regexMenu]]. O menu aparecerá próximo ao cursor do mouse, permitindo selecionar uma busca com o próprio mouse, com as setas do teclado e Enter ou com os números de 1 a 9.',
      },
      { t: 'p', text: 'Ao selecionar uma busca, o aplicativo preenche automaticamente o campo de pesquisa do jogo.' },
      { t: 'demo', demo: 'f6', caption: 'Buscas favoritas para uma campanha de Crossbow.' },
      {
        t: 'tip',
        text: '**Dica:** você pode personalizar o comportamento do menu rápido em **Configurações → Regex e mapas**, incluindo quais buscas serão exibidas, o fechamento automático do menu e a opção de lembrar a última escolha.',
      },
      { t: 'goto', label: 'Abrir a Regex', route: '/regex' },
    ],
  },
  {
    id: 'mapas',
    icon: 'target',
    title: 'Mapas',
    short: 'Quais mapas valem a pena.',
    intro: 'A ferramenta de Mapas ajuda você a decidir quais Waystones vale a pena fazer e quais é melhor evitar, de acordo com a sua build. Ela fica dentro da aba Regex.',
    blocks: [
      {
        t: 'p',
        text: 'Você marca uma vez os modificadores que atrapalham e os que você procura, e o Guia do Exilado usa essas escolhas para montar as buscas do baú e do trade.',
      },
      { t: 'h', text: 'Busca' },
      {
        t: 'p',
        text: 'A tela abre com a sua busca pronta. Clique em **Copiar** e cole no baú com Ctrl+F e Ctrl+V, ou em **Trade** para procurar Waystones no site com a mesma busca. Liga, tier e preço valem só para o Trade.',
      },
      { t: 'p', text: 'Clique em **Mudar modificadores** para escolher o que entra na busca:' },
      {
        t: 'list',
        items: [
          '**Quero**: clique uma vez no modificador que você procura. Nas propriedades, como raridade ou tamanho dos grupos de monstros, dá para colocar um valor mínimo.',
          '**Não quero**: clique duas vezes no modificador que atrapalha a sua build.',
          '**Desmarcar**: clique mais uma vez.',
        ],
      },
      { t: 'p', text: 'O que você marca fica guardado em perfis. Nos três pontinhos dá para criar outros, por exemplo um para cada build ou para cada estratégia de farm.' },
      { t: 'h', text: 'Histórico de mapas e Sessões' },
      {
        t: 'p',
        text: 'As duas telas ficam no menu ao lado, em **Geral**. O Guia do Exilado anota cada mapa que você faz. Em **Histórico de mapas**, você vê o tempo médio, o melhor tempo e em quantos mapas morreu. Clique em um mapa para ver só ele, com o chefe e cada vez que você fez. Em **Sessões**, você vê como foi cada vez que jogou: quantos mapas fez, quantos por hora e onde o tempo foi. Dentro de um mapa, o tempo dele aparece por cima do jogo: arraste para mudar de lugar, ou desligue em **Configurações**, no bloco **Tempo do mapa**. Para somar a currency do mapa, aperte [[hk:countCurrency]], ou passe o mouse no tempo do mapa e clique nas moedas. Depois use **Ctrl+C** com o mouse em cima de cada pilha, antes de guardar. Ou aperte [[hk:readCurrency]] com o inventário aberto e o mouse fora dos itens: o app lê tudo de uma vez. O botão da bolsa, que aparece ao passar o mouse na cápsula, faz o mesmo. Na primeira vez, leia só com o que você sempre carrega: esse é o seu estoque e não entra na soma. Se o estoque mudar, deixe no inventário só o que é seu e clique na balança da cápsula para salvar de novo. Depois, leia antes de guardar o que pegou em cada mapa. O que o app não conseguir ler fica com um quadrado rosa por cima do jogo por 20 segundos: some com **Ctrl+C**, e o quadrado sai. Os itens lidos ficam com um contorno fino. Clique no **x** de um deles para tirar aquela pilha da soma ou, depois de salvar o estoque, para tirar do estoque. Com Ctrl apertado, o x não pega o clique. A lista do que foi somado fica embaixo da cápsula até você contar outra coisa ou entrar em outro mapa. A leitura só funciona com o jogo em 1080p. O total, com os preços do poe.ninja, aparece junto do tempo, com os divines por hora do mapa. Na cidade e no esconderijo, a soma vai para o mapa de onde você saiu. Se você fez mapas sem contar, a próxima contagem é dividida em partes iguais entre eles e o mapa atual: desmarque **Dividir por** na cápsula para contar só o mapa atual. Passe o mouse na cápsula para desfazer a última soma. O total fica guardado com o tempo de cada mapa, e as duas telas mostram os divines por hora: em **Histórico de mapas**, só com o tempo dentro dos mapas contados; em **Sessões**, com todo o tempo jogado. Em **Sessões**, marque mapas da lista para ver o tempo total e os divines por hora só deles, ou para apagar da sessão.',
      },
      { t: 'h', text: 'Painel do Waystone' },
      {
        t: 'p',
        text: 'Dentro do jogo, passe o mouse em cima de um Waystone e aperte [[hk:omnikey]]. Um painel mostra os números do mapa e uma avaliação (Bom, Risco baixo, médio ou alto), com os modificadores perigosos e os procurados no topo.',
      },
      { t: 'goto', label: 'Abrir Regex → Mapas', route: '/regex?type=maps' },
    ],
  },
  {
    id: 'filtro',
    icon: 'layers',
    title: 'Filtro de itens',
    short: 'Esconda o que não interessa.',
    intro: 'A ferramenta de Filtro permite ajustar o filtro de itens que você já usa, como o NeverSink ou um feito no FilterBlade. Você pode esconder o que não interessa e dar mais destaque ao que importa para a sua build.',
    blocks: [
      {
        t: 'p',
        text: 'A grande vantagem é que suas mudanças não se perdem: quando o filtro original recebe uma atualização, você aplica a versão nova com um clique e tudo o que você mudou continua lá.',
      },
      { t: 'h', text: 'Como usar' },
      {
        t: 'steps',
        items: [
          'Siga um filtro no site e selecione-o nas opções do jogo. Assim que o jogo baixar o filtro, ele aparece na ferramenta.',
          'Navegue pelas categorias no menu lateral. Para esconder um tier inteiro, basta desmarcar a caixinha ao lado dele.',
          'Para mudar o destaque de um item, abra o tier e arraste o item para outro tier. Você também pode usar o botão direito do mouse.',
          'Clique em **Aplicar no jogo**. Dentro do jogo, o filtro aparece com o nome **GuiaDoExilado**.',
        ],
      },
      { t: 'demo', demo: 'filter', caption: 'Mudanças no filtro "Zahduk campanha Crossbow", com duas moedas trocadas de tier.' },
      { t: 'h', text: 'Desfazer mudanças' },
      {
        t: 'p',
        text: 'Todas as alterações ficam reunidas em **Suas mudanças**. Você pode desfazer uma por uma ou voltar para o filtro original quando quiser.',
      },
      { t: 'h', text: 'Quando o filtro atualizar' },
      {
        t: 'list',
        items: [
          'Um ponto aparece na aba Filtro avisando que há uma versão nova. Clique em **Aplicar no jogo** para usá-la com as suas mudanças.',
          'Se quiser conferir na hora, **Buscar atualização** procura a versão mais recente do filtro.',
          'Se alguma mudança não fizer mais sentido na versão nova, ela fica marcada em **Suas mudanças** para você revisar.',
        ],
      },
      { t: 'h', text: 'Filtros do Zahduk' },
      {
        t: 'p',
        text: 'Os meus filtros de item, prontos para seguir. Clique em **Seguir no site**, depois em **Follow**, e escolha o filtro no jogo.',
      },
      { t: 'tip', text: '**Dica:** o filtro original no site continua igual. As suas mudanças ficam guardadas apenas no Guia do Exilado.' },
      { t: 'goto', label: 'Abrir o Filtro', route: '/filtro' },
    ],
  },
  {
    id: 'upgrader',
    icon: 'swords',
    title: 'Upgrader',
    short: 'O item é melhor que o seu?',
    intro: 'O Upgrader mostra se um item é melhor para a sua build antes de você comprar ou equipar. É ideal para não gastar moedas em algo que, no fim, deixaria o personagem mais fraco.',
    blocks: [
      {
        t: 'p',
        text: 'Para funcionar, ele usa o Path of Building 2 instalado no seu computador. Cole o código do seu personagem uma vez e atualize quando ele mudar.',
      },
      { t: 'h', text: 'Como usar' },
      {
        t: 'steps',
        items: [
          'Instale o Path of Building 2. O Guia do Exilado encontra o programa sozinho; se não encontrar, indique a pasta em **Configurações → Integrações**.',
          'No Path of Building 2, importe o seu personagem e selecione a sua habilidade principal de dano. Depois cole o código no **Upgrader** (também vale link do pobb.in ou o arquivo).',
          'No jogo, passe o mouse em cima de um item e aperte [[hk:pobCompare]]. Um card mostra uma nota e o que melhora ou piora.',
        ],
      },
      { t: 'demo', demo: 'upgrader', caption: 'Card de um arco com a build "Pathfinder ice shot".' },
      { t: 'p', text: 'Dentro do app, a ferramenta tem três abas:' },
      {
        t: 'list',
        items: [
          '**Equipamento**: mostra os números do seu personagem e o que ele usa. Clique no item que quer melhorar.',
          '**Comparar item**: mostra a comparação completa, linha por linha, entre o item novo e o que você está usando.',
          '**Buscar upgrades**: procura no trade itens que melhoram o seu personagem e mostra a nota de cada um.',
        ],
      },
      { t: 'h', text: 'Como ler a nota' },
      {
        t: 'p',
        text: 'A nota **50** significa que o item é igual ao que você já está usando. Acima de 50, ele é melhor; abaixo, é pior. Se o item deixar alguma resistência abaixo do máximo ou faltar mana, nível ou atributo para usá-lo, o card avisa, mesmo com uma nota alta.',
      },
      { t: 'h', text: 'Meu personagem' },
      {
        t: 'p',
        text: 'O Upgrader compara sempre com o **seu personagem**. Importe ele no Path of Building 2, copie o código e cole no **Upgrader** ou em **Meu personagem**: é o mesmo nos dois. Cole de novo quando subir de nível ou trocar de item.',
      },
      { t: 'tip', text: '**Dica:** a tela **Meu personagem** também mostra o que falta para chegar na etapa atual da build que você segue. Na barra de cima do Upgrader você escolhe se quer avaliar o item para **Mapa** ou para **Chefe**.' },
      { t: 'goto', label: 'Abrir o Upgrader', route: '/upgrader' },
      { t: 'goto', label: 'Abrir Meu personagem', route: '/meu-personagem' },
    ],
  },
  {
    id: 'preco',
    icon: 'diamond',
    title: 'Checagem de preço',
    short: 'Quanto vale o item.',
    intro: 'A checagem de preço mostra quanto vale um item sem você precisar sair do jogo. Ela consulta o site de trade oficial e traz os anúncios mais parecidos com o seu item.',
    blocks: [
      {
        t: 'p',
        text: 'Passe o mouse em cima do item e aperte uma das teclas abaixo. A janela de preço abre ao lado do inventário ou do baú, sem cobrir o item, e você continua jogando normalmente.',
      },
      {
        t: 'keys',
        rows: [
          { hk: 'priceCheck', text: 'Abre a janela de preço, que fecha sozinha quando você afasta o mouse. Segure Ctrl para mantê-la aberta.' },
          { hk: 'priceLocked', text: 'Abre a janela de preço e ela fica na tela até você apertar Esc ou clicar fora.' },
        ],
      },
      { t: 'h', text: 'O que a janela mostra' },
      {
        t: 'list',
        items: [
          '**Valor estimado**: uma faixa de preço calculada a partir dos anúncios mais baratos e parecidos, com o quanto dá para confiar nela.',
          '**Anúncios**: preço, nível do item, vendedor e há quanto tempo o item está à venda. O ícone de olho mostra o item do anúncio.',
          '**Sussurro**: envia a mensagem pronta para o vendedor com um clique.',
          '**Moedas**: preço atual do poe.ninja, valor da pilha inteira e preço por unidade.',
        ],
      },
      { t: 'h', text: 'Ajustar a busca' },
      {
        t: 'p',
        text: 'Cada modificador pode ser marcado ou desmarcado, com valor mínimo e máximo. O controle **Margem** define o quanto a busca é rígida: à esquerda, só valores iguais ou melhores que os do seu item; mais à direita, também itens mais fracos. Com **Auto** ligado, o app escolhe os modificadores e o controle define só a margem. Você também pode trocar a liga no topo da janela.',
      },
      { t: 'h', text: 'Conta do trade' },
      {
        t: 'p',
        text: 'Conectar sua conta do trade é opcional, mas deixa as buscas e o Upgrader mais completos. Para isso, vá em **Configurações → Preço → Entrar** e faça login na página oficial. O Guia do Exilado não tem acesso à sua senha.',
      },
      {
        t: 'tip',
        kind: 'warn',
        text: '**Dica:** se aparecer "Aguarde" com alguns segundos, é o limite de buscas do site de trade. Espere o tempo indicado e tente de novo.',
      },
    ],
  },
  {
    id: 'paineis',
    icon: 'window',
    title: 'Painéis no jogo',
    short: 'Informações por cima do jogo.',
    intro: 'Os painéis aparecem por cima do jogo quando você aperta uma tecla. Eles trazem informações na hora, sem você precisar abrir sites ou sair da partida.',
    blocks: [
      { t: 'h', text: 'Informações do item' },
      {
        t: 'p',
        text: 'Passe o mouse em cima de um item e aperte [[hk:omnikey]]. O painel que aparece depende do item:',
      },
      {
        t: 'list',
        items: [
          '**Equipamentos e outros itens**: atalhos para a Wiki, o PoE2DB e o Craft of Exile. Com uma build no Upgrader, aparece também o botão para buscar um upgrade.',
          '**Waystones**: a avaliação do mapa, explicada na seção Mapas.',
          '**Gemas**: os grupos de gemas da sua build, na etapa do seu nível. Use [[hk:gemSetPrev]] e [[hk:gemSetNext]] para trocar de grupo e clique numa gema para buscá-la no jogo.',
        ],
      },
      { t: 'h', text: 'Outros painéis' },
      {
        t: 'keys',
        rows: [
          { hk: 'zoneLayouts', text: 'Mostra os layouts da área atual. Escolha o desenho igual ao seu minimapa.' },
          { hk: 'passiveTree', text: 'Mostra a árvore da sua build por cima da árvore do jogo. Verde é ponto novo, branco continua e vermelho sai.' },
          { hk: 'stashPrices', text: 'Mostra o preço de cada item de uma aba especial do baú, como Moedas ou Essências, com a imagem apagada do que falta. Aperte de novo para esconder. Também grava o gasto de um craft.' },
          { hk: 'runeshape', text: 'Mostra as recompensas possíveis das runas, com o preço de cada uma.' },
          { hk: 'readRunes', text: 'Com a lista Runeshape Combinations aberta no jogo, mostra ao lado de cada linha quanto ela vale, já com a quantidade, e marca a melhor.' },
        ],
      },
      { t: 'h', text: 'Gasto de um craft' },
      {
        t: 'list',
        items: [
          'Abra o baú, aperte [[hk:stashPrices]] e use **Ctrl+C** no item que vai craftar. Depois, use **Ctrl+C** em cada currency que pretende gastar.',
          'Para gravar tudo de uma vez, aperte [[hk:readCurrency]] com a aba aberta no jogo e o mouse fora dos itens. Serve uma aba comum ou a aba especial escolhida no app. Para somar mais abas, abra cada uma e aperte de novo: pilhas iguais viram uma quantidade só, e ler a mesma aba duas vezes não conta em dobro. Depois do craft, leia de novo cada aba: a diferença é o gasto. Só conta o que está nas abas, não no inventário. Só funciona com o jogo em 1080p, e não lê aba quad. O painel mostra todas as que foram gravadas, com a quantidade. Na lista maior ficam as de pagar compras (Divine, Exalted e Chaos) e, depois, as que você gastar. As que o app não leu ficam com um quadrado rosa: use **Ctrl+C** nelas.',
          'Faça o craft. Se comprar mais currency no meio, clique em **Somar compra** e use **Ctrl+C** na pilha comprada, antes de guardar. Depois clique na currency com que pagou, digite a quantidade e aperte **Enter**. Se a pilha copiada não é o que você comprou, corrija o campo **Comprou** antes. O que você pagou não conta como gasto do craft. Se a compra não é para o craft, clique em **Só paguei**.',
          'No fim, use **Ctrl+C** no mesmo item e de novo nas currencies que gastou. Se alguma acabou, clique em **Acabou**. Depois clique em **Finalizar craft**: o que não foi copiado de novo conta como não gasto.',
          'Para ver o gasto durante o craft, use **Ctrl+C** de novo em uma currency já gravada: o painel mostra quanto dela foi gasto e o total até agora. Ao finalizar, vale a última quantidade copiada.',
          'Para esconder só os preços, os ícones e a lista de abas do baú, clique no olho do painel. O craft continua à mostra, e a escolha fica salva até você clicar de novo.',
          'Para liberar a tela, clique em **−** no painel: só o gasto fica à mostra e a contagem continua, mesmo com o baú fechado. O **+** abre tudo de novo.',
          'Se alguma quantidade ficou errada, clique no lápis da currency para corrigir quanto **tinha** no início, quanto **comprou** e quanto **sobrou**: digite no campo e aperte **Enter**. Enquanto você digita, o teclado fica no painel; **Enter** ou **Esc** o devolvem ao jogo. Funciona também com o craft já salvo, enquanto ele estiver no painel. Para voltar atrás, clique em **Desfazer**: ao lado dele fica escrito o passo que será desfeito.',
          'O craft vai para o histórico, com o item inicial, o item final, as currencies gastas e o total. Lá você pode anotar o preço do item base e o de venda.',
        ],
      },
      { t: 'goto', label: 'Abrir Gasto de craft', route: '/ferramentas?tab=craft-cost' },
      { t: 'h', text: 'Itens comprados' },
      {
        t: 'list',
        items: [
          'Use **Ctrl+C** em um item à venda. Se o texto trouxer o preço do vendedor, o card do item mostra **Adicionar às compras**. Clique depois de comprar; para voltar atrás, clique em **Desfazer**.',
          'A lista fica em **Compras**, com o item, a data, o preço pago e o total. Se pagou outro valor, corrija em **Paguei**.',
        ],
      },
      { t: 'goto', label: 'Abrir Compras', route: '/ferramentas?tab=purchases' },
      { t: 'h', text: 'Mover, fixar e fechar' },
      {
        t: 'list',
        items: [
          'Você pode arrastar os cards e a árvore para onde preferir e fixá-los com a tachinha.',
          'Ao abrir um painel novo, o anterior fecha, a não ser que esteja fixado.',
          'Um toque no [[k:ESC]] fecha o painel aberto.',
        ],
      },
      {
        t: 'tip',
        text: '**Dica:** em **Configurações → Geral e interface** você pode ligar ou desligar cada painel e mudar o tamanho, a posição e o visual.',
      },
    ],
  },
  {
    id: 'economia',
    icon: 'coins',
    title: 'Economia',
    short: 'Preços da liga.',
    intro: 'A aba Economia mostra os preços do poe.ninja dentro do app, separados por categoria. É útil para saber o que vale a pena vender e acompanhar o mercado da liga.',
    blocks: [
      {
        t: 'list',
        items: [
          '**Categorias**: no menu da esquerda ficam Moedas, Fragmentos, Runas, Essências, Gemas, Delírio e outras. A estrela guarda um item nos seus **Favoritos**.',
          '**Destaques**: no topo aparecem os itens em destaque no momento, junto com a escolha da liga.',
          '**Variação**: cada item mostra o valor atual, um gráfico pequeno e quanto o preço mudou nos últimos 7 dias.',
          '**Cotações**: quanto cada moeda vale agora e quanto foi trocado por hora.',
          '**Começo de liga**: o que mais subiu e o que mais caiu na primeira semana das últimas ligas.',
          '**Flip**: o que dá para comprar e vender com ganho nas trocas do jogo.',
          '**Pelo nome**: procure um único, gema, moeda ou base e veja o preço médio.',
          '**Gamble**: bases que valem um Orb of Chance.',
          '**Conversor**: converte valores entre moedas, por exemplo quantos Exalted valem um Divine.',
        ],
      },
      { t: 'tip', text: '**Dica:** a pesquisa procura em todas as categorias de uma vez.' },
      { t: 'goto', label: 'Abrir a Economia', route: '/economia' },
    ],
  },
  {
    id: 'guias',
    icon: 'book',
    title: 'Guias e Builds',
    short: 'Guias, builds e a sua build.',
    intro: 'Na aba Guias você encontra textos curtos para ler dentro do app, na aba Builds, uma biblioteca de builds de criadores de conteúdo, e na aba Build do guia, a build que você segue.',
    blocks: [
      { t: 'h', text: 'Guias' },
      {
        t: 'p',
        text: 'Os guias são separados por tema (Campanha, Endgame, Farm, Crafting e Economia) e por nível (iniciante, intermediário e avançado). Você pode guardar os que quiser em **Favoritos** ou em **Ler mais tarde**, e o **Histórico** mostra o que você já leu.',
      },
      { t: 'h', text: 'Builds' },
      {
        t: 'p',
        text: 'Escolha a classe, se a build é para começo de liga ou endgame e o idioma do guia. Em **Ver build** você encontra o resumo, o estilo de jogo, a dificuldade e os links do criador, como guia escrito, vídeo e Path of Building.',
      },
      { t: 'h', text: 'Seguir uma build' },
      {
        t: 'p',
        text: 'Clique em **Seguir** numa build da biblioteca ou cole um código do Path of Building ou um link (pobb.in, poe.ninja, Maxroll, Mobalytics) na aba **Build do guia**. O app separa a build nas etapas do criador e mostra as gemas, os itens, a árvore e as notas de cada uma. No jogo, [[hk:followBuild]] mostra a etapa do seu nível. Build de um personagem do poe.ninja tem o botão **Atualizar**: quando a build mudar lá, um clique traz a versão nova.',
      },
      {
        t: 'tip',
        text: '**Build do guia e Meu personagem:** a build que você segue aparece nas gemas e na árvore ([[hk:passiveTree]]). O Upgrader usa só o **seu personagem**.',
      },
      { t: 'goto', label: 'Abrir os Guias', route: '/guias' },
      { t: 'goto', label: 'Abrir Build do guia', route: '/minha-build' },
    ],
  },
  {
    id: 'castelos',
    icon: 'shield',
    title: 'Castelos',
    short: 'A guerra das facções da liga.',
    intro: 'Na liga Conquerors of Wraeclast, as facções Ezomyte, Maraketh e Karui disputam os castelos do atlas. O botão **Castelos** aparece no menu ao lado enquanto a guerra está valendo.',
    blocks: [
      {
        t: 'list',
        items: [
          '**Placar**: quantos castelos cada facção tem, a parte do atlas e quanto mudou hoje.',
          '**Ranking e conquistas**: os jogadores com mais castelos e os castelos que trocaram de dono desde que você abriu o app.',
          '**Mapa da guerra**: cada castelo com o emblema da facção. O tracejado dourado marca a fronteira entre facções.',
        ],
      },
      {
        t: 'p',
        text: 'Digite a sua conta (**Nome#1234**) para ver os seus castelos em destaque: brilho dourado e coroa nos seus, brilho vermelho e um triângulo de perigo nos que estão sob ataque.',
      },
      {
        t: 'tip',
        text: '**Dica:** em **Configurações → Geral e interface → Castelos** você liga o card por cima do jogo e os avisos do Windows quando um castelo seu for atacado ou perdido.',
      },
      { t: 'goto', label: 'Abrir os Castelos', route: '/castelos' },
    ],
  },
  {
    id: 'templo',
    icon: 'diamond',
    title: 'Vaal Temple (beta)',
    short: 'Planeje o templo da Atziri antes de gastar suas cartas.',
    intro: 'Aqui você monta o templo da Atziri com calma, fora do jogo. Ajuda bastante quando você não sabe onde colocar uma sala ou quer planejar o templo inteiro antes de começar. Você não precisa decorar as regras: o app mostra onde cada sala entra e, quando ela não entra, diz o motivo.',
    blocks: [
      {
        t: 'list',
        items: [
          '**Montar**: escolha uma sala e clique em um dos espaços acesos. Você pode salvar seus layouts e copiar um código para um amigo abrir o mesmo templo no app dele.',
          '**Meu templo**: para usar enquanto você joga. Deixe o templo igual ao seu, marque as cartas e os medalhões que saíram e clique em **Ver onde colocar**. O app mostra a ordem e o lugar de cada carta.',
          '**Layouts prontos**: três templos já montados, um para chegar na Atziri, um para farmar o templo inteiro e um com muitas Smithies. Todos abrem passo a passo.',
          '**Salas e regras**: o que cada sala dá em cada tier e com quais ela combina.',
        ],
      },
      {
        t: 'p',
        text: '**Exemplo:** saíram um Path, uma Garrison e uma Smithy. Marque as três em Meu templo, clique em **Ver onde colocar** e coloque no jogo na ordem que aparecer.',
      },
      {
        t: 'tip',
        text: '**Dica:** algumas salas somem depois da corrida. Clique nelas no app antes de ir para a próxima rodada, e o seu templo continua igual ao do jogo.',
      },
      { t: 'goto', label: 'Abrir o Vaal Temple', route: '/templo' },
    ],
  },
  {
    id: 'ferramentas',
    icon: 'sliders',
    title: 'Ferramentas',
    short: 'Funções menores do dia a dia.',
    intro: 'Funções menores que ajudam no dia a dia do jogo. Elas ficam no menu ao lado: Economia em **Em destaque**; Craft e Instill em **Itens**; Busca ao vivo, Macros, Alarmes, Notas e Roleta de classe em **Ferramentas**.',
    blocks: [
      { t: 'h', text: 'Macros' },
      {
        t: 'p',
        text: 'Os macros enviam comandos de chat sem você precisar digitar. Aperte [[hk:hideout]] para ir direto ao hideout ou [[hk:macroMenu]] para abrir um menu com os seus comandos, como /exit, /dnd e /played. Escolha com o mouse ou com os números de 1 a 9.',
      },
      { t: 'demo', demo: 'macros', caption: 'Menu de macros com os comandos de chat cadastrados.' },
      { t: 'h', text: 'Simulador de Craft' },
      {
        t: 'p',
        text: 'Teste moedas, essências e omens em uma base sem gastar nada no jogo. O **Pool de modificadores** mostra o que pode sair e a chance de cada modificador.',
      },
      { t: 'h', text: 'Instill' },
      {
        t: 'p',
        text: 'Procure uma passiva pelo nome ou pelo efeito e veja as três emoções que ela pede. A ordem importa: siga os números 1, 2 e 3. **Buscar no jogo** acha a passiva para você.',
      },
      { t: 'h', text: 'Alarmes e Notas' },
      {
        t: 'list',
        items: [
          '**Alarmes**: crie um temporizador ou escolha um horário. O aviso toca um som e aparece por cima do jogo.',
          '**Notas**: um caderno com modelos e lista de objetivos. Você pode fixar uma nota por cima do jogo.',
        ],
      },
      { t: 'goto', label: 'Abrir os Macros', route: '/ferramentas' },
    ],
  },
  {
    id: 'configuracoes',
    icon: 'gear',
    title: 'Configurações',
    short: 'Onde fica cada opção.',
    intro: 'As Configurações ficam no botão de engrenagem, no topo da janela. Se não souber onde está uma opção, use a pesquisa no topo do menu.',
    blocks: [
      {
        t: 'list',
        items: [
          '**Geral e interface**: idiomas, tamanho da janela, abrir com ESC e as opções de cada painel do jogo.',
          '**Integrações**: personagem, jogo e Path of Building 2.',
          '**Campanha**: como o guia e o cronômetro funcionam.',
          '**Regex e mapas**: opções do menu rápido e o perfil de mapas ativo.',
          '**Preço**: opções da checagem de preço e a sua conta do trade.',
          '**Transmissão (OBS)**: link para mostrar o Guia na sua live.',
          '**Versão**: versão instalada e botão de atualizar.',
        ],
      },
      {
        t: 'tip',
        text: '**Dica:** a **Escala da interface** muda o tamanho da janela principal, e o **Tamanho geral dos overlays** muda todos os painéis do jogo de uma vez.',
      },
      { t: 'goto', label: 'Abrir Configurações', route: '/configuracoes' },
    ],
  },
];
