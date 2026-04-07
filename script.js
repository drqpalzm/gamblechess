class NetworkManager {
    constructor(gameInstance) {
        this.game = gameInstance;
        this.peer = null;
        this.connection = null;
        this.isHost = false;
    }

    hostGame() {
        this.isHost = true;
        
        const peerConfig = {
            debug: 3, // --- NEW: Forces PeerJS to print EXACTLY what the router is doing ---
            config: {
                iceServers: [
                    { urls: 'stun:stun.l.google.com:19302' },
                    { urls: 'stun:global.stun.twilio.com:3478' },
                    {
        urls: "turn:global.relay.metered.ca:80",
        username: "7abad6fe03df4b54295377f6",
        credential: "BaNATL65x8XOquZ6",
      },
      {
        urls: "turn:global.relay.metered.ca:80?transport=tcp",
        username: "7abad6fe03df4b54295377f6",
        credential: "BaNATL65x8XOquZ6",
      },
      {
        urls: "turn:global.relay.metered.ca:443",
        username: "7abad6fe03df4b54295377f6",
        credential: "BaNATL65x8XOquZ6",
      },
      {
        urls: "turns:global.relay.metered.ca:443?transport=tcp",
        username: "7abad6fe03df4b54295377f6",
        credential: "BaNATL65x8XOquZ6",
      },
                ]
            }
        };

        const shortId = Math.floor(1000 + Math.random() * 9000).toString();
        this.peer = new Peer("gamblechess-" + shortId, peerConfig); 
        
        this.peer.on('open', (id) => {
            const displayId = id.replace("gamblechess-", "");
            document.getElementById('connection-status').innerHTML = `Room Code: <br><b style="color:red; font-size:24px; letter-spacing: 2px;">${displayId}</b><br>Send this to your friend!`;
        });

        this.peer.on('connection', (conn) => {
            console.log("🔥 HOST: Connection request received from Guest!");
            
            conn.on('open', () => {
                console.log("🔥 HOST: Data channel is fully OPEN!");
                this.connection = conn;
                document.getElementById('connection-status').textContent = "Friend Connected! Starting game...";
                this.setupHostListeners();

                this.sendHostAction('TOGGLE_DEBUG', this.game.settings.debugMode);
                
                setTimeout(() => {
                    console.log("🔥 HOST: Starting game UI and sending Board State...");
                    
                    // --- FIX: Disable Auto-Flip for Multiplayer and ensure White perspective ---
                    this.game.settings.autoFlip = false;
                    const boardElement = document.querySelector('.board');
                    if (boardElement) boardElement.classList.remove('flipped');
                    
                    this.game.startGame();
                    this.broadcastState();
                    console.log("🔥 HOST: Board state sent successfully!");
                }, 1500);
            });
        });

        this.peer.on('error', (err) => {
            console.error("PeerJS Error:", err.type);
            if (err.type === 'unavailable-id') {
                this.hostGame(); 
            }
        });
    }

    joinGame(hostId) {
        this.isHost = false;
        
        const peerConfig = {
            debug: 3, // --- NEW: Maximum Network Logging ---
            config: {
                iceServers: [
                    { urls: 'stun:stun.l.google.com:19302' },
                    { urls: 'stun:global.stun.twilio.com:3478' },
                    {
                        urls: 'turn:openrelay.metered.ca:80',
                        username: 'openrelayproject',
                        credential: 'openrelayproject'
                    },
                    {
                        urls: 'turn:openrelay.metered.ca:443',
                        username: 'openrelayproject',
                        credential: 'openrelayproject'
                    },
                    {
                        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
                        username: 'openrelayproject',
                        credential: 'openrelayproject'
                    }
                ]
            }
        };

        this.peer = new Peer(peerConfig);
        
        this.peer.on('open', () => {
            document.getElementById('connection-status').textContent = "Connecting to Host...";
            
            let cleanId = hostId.replace("gamblechess-", "").trim();
            // --- FIX: Removed { reliable: true } to prevent SCTP hangs on free TURN servers ---
            this.connection = this.peer.connect("gamblechess-" + cleanId); 
            
            this.connection.on('open', () => {
                document.getElementById('connection-status').textContent = "Connected! Waiting for host to start...";
                this.setupGuestListeners();
                this.sendAction('TOGGLE_DEBUG', this.game.settings.debugMode);
            });
        });

        this.peer.on('error', (err) => {
            document.getElementById('connection-status').innerHTML = `<span style="color:red">Connection failed: ${err.type}</span>`;
            console.error("PeerJS Join Error:", err);
        });
    }

    setupHostListeners() {
        this.connection.on('data', (data) => {
            // (Inside setupHostListeners under if (data.type === 'GUEST_ACTION'))
                if (data.action === 'EXECUTE_MOVE') {
                    this.game.isProcessingMove = true;
                    this.game.makeMove(data.data.from, data.data.to).finally(() => {
                        this.game.isProcessingMove = false;
                    });
                }
                
            if (data.type === 'GUEST_ACTION') {
                if (data.action === 'SPIN_SLOT') this.game.playSlotMachine();
                if (data.action === 'PROMOTION_CHOSEN') {
                    if (this.game.network.pendingPromotionResolve) {
                        let promPiece;
                        switch(data.data) {
                            case PIECE_TYPES.QUEEN: promPiece = new Queen('black'); break;
                            case PIECE_TYPES.ROOK: promPiece = new Rook('black'); break;
                            case PIECE_TYPES.BISHOP: promPiece = new Bishop('black'); break;
                            case PIECE_TYPES.KNIGHT: promPiece = new Knight('black'); break;
                        }
                        this.game.network.pendingPromotionResolve(promPiece);
                        this.game.network.pendingPromotionResolve = null;
                    }
                }
                // --- NEW: GUEST DEBUG ROUTING ---
                if (data.action === 'GUEST_DEBUG_ACTION') {
                    if (data.data.type === 'DELETE') {
                        this.game.board.setPiece(data.data.coords, null);
                    } else if (data.data.type === 'PLACE') {
                        const types = {
                            'pawn': Pawn, 'knight': Knight, 'bishop': Bishop, 'rook': Rook, 'queen': Queen, 'king': King,
                            'mega_knight': MegaKnight, 'musketeer': Musketeer, 'homeless_man': HomelessMan,
                            'mexican': Mexican, 'la_cucaracha': LaCucaracha, 'freddy_fazbear': FreddyFazbear,
                            'royal_ghost': RoyalGhost, 'baby': Baby, 'wall': Wall, 'irs_agent': IRSAgent,
                            'waifu': Waifu, 'saul_goodman': SaulGoodman, 'impostor': Impostor
                        };
                        const PieceClass = types[data.data.pieceData.type];
                        if (PieceClass) {
                            const p = new PieceClass(data.data.pieceData.color);
                            this.game.board.setPiece(data.data.coords, p);
                            if (p.type === PIECE_TYPES.HOMELESS_MAN) this.game.specialAbilities.homelessMen.push({position: data.data.coords, color: p.color});
                        }
                    } else if (data.data.type === 'ADD_RAGE') {
                        this.game.rage.white += data.data.rageAmount;
                        this.game.rage.black += data.data.rageAmount;
                        this.game.updateRageDisplay();
                    } else if (data.data.type === 'SKIP_TURN') {
                        this.game.skipTurn(); 
                        return; // skipTurn automatically broadcasts, so we exit here
                    }
                    
                    this.game.updateUI();
                    this.broadcastState(); // Host forces the Guest's screen to update with the new reality
                }

                if (data.action === 'TOGGLE_DEBUG') {
                    this.game.opponentDebugMode = data.data;
                    this.game.updateDebugMarker();
                }
                // --- NEW: Sync Shop Purchases ---
                if (data.action === 'SYNC_SLOT_MACHINE') {
                    this.game.rage.black -= data.data.cost;
                    this.game.addPieceToBar('black', data.data.piece);
                    this.game.updateRageDisplay();
                    this.game.updateUI();
                    this.broadcastState();
                }
                if (data.action === 'SYNC_SLOT_MACHINE') {
                    this.game.rage.black -= data.data.cost;
                    this.game.rage.black += data.data.payout;
                    this.game.updateRageDisplay();
                    this.broadcastState();
                }
                if (data.action === 'SYNC_SHOP_PURCHASE') {
                    this.game.rage.black -= data.data.cost;
                    this.game.updateRageDisplay();
                    if (data.data.item === "1") { this.game.hasMegaKnight.black = true; this.game.showMegaKnightPlacementDialog('black'); }
                    if (data.data.item === "2") this.game.lebronCount.black++;
                    if (data.data.item === "3") this.game.nukeCount.black++;
                    if (data.data.item === "4") this.game.placeTheBaby();
                    if (data.data.item === "5") this.game.placeQueen();
                    if (data.data.item === "6") this.game.placeWall();
                    if (data.data.item === "7") this.game.placeSaulGoodman();
                    if (data.data.item === "8") this.game.placeWaifu();
                    setTimeout(() => { this.broadcastState(); }, 500);
                }
                if (data.action === 'REQUEST_CASINO') {
                    const dialog = document.createElement('div');
                    dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #222; color: #fff; padding: 30px; border-radius: 15px; box-shadow: 0 0 40px #9C27B0; z-index: 6000; text-align: center; font-family: Arial, sans-serif; width: 400px; border: 4px solid #9C27B0;`;
                    dialog.innerHTML = `
                        <h2 style="color: #E1BEE7; margin-bottom: 15px;">🕹️ CASINO INVITE 🕹️</h2>
                        <p style="font-size: 18px; margin-bottom: 25px;">Your opponent wants to visit the Casino.<br><br>Do you accept so you can BOTH play?</p>
                        <div style="display: flex; justify-content: center; gap: 20px;">
                            <button id="arc-accept" style="padding: 12px 24px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Accept</button>
                            <button id="arc-deny" style="padding: 12px 24px; background: #f44336; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Deny</button>
                        </div>`;
                    document.body.appendChild(dialog);
                    document.getElementById('arc-accept').onclick = () => { 
                        dialog.remove(); 
                        if (this.isHost) this.sendHostAction('CASINO_RESPONSE', true);
                        else this.sendAction('CASINO_RESPONSE', true);
                    };
                    document.getElementById('arc-deny').onclick = () => { 
                        dialog.remove(); 
                        if (this.isHost) this.sendHostAction('CASINO_RESPONSE', false);
                        else this.sendAction('CASINO_RESPONSE', false);
                    };
                }
                if (data.action === 'START_MINIGAME') {
                    if (data.data === 'blackjack') this.game.openBlackjackLobby();
                    if (data.data === 'roulette') this.game.openRouletteLobby();
                    if (data.data === 'horse') this.game.openHorseLobby();
                }

                if (data.action === 'UPDATE_ROULETTE_BET') {
                    const prefix = this.isHost ? 'rl-b' : 'rl-w'; // Host updates Black's UI, Guest updates White's UI
                    const betInput = document.getElementById(`${prefix}-bet`);
                    if (betInput) {
                        betInput.value = data.data.bet;
                        document.getElementById(`${prefix}-type`).value = data.data.type;
                        const numInput = document.getElementById(`${prefix}-num`);
                        numInput.value = data.data.num;
                        numInput.style.display = data.data.type === 'single' ? 'inline-block' : 'none';
                    }
                }
                if (data.action === 'CASINO_RESPONSE') {
                    if (this.game.network.pendingCasinoResolve) {
                        this.game.network.pendingCasinoResolve(data.data);
                        this.game.network.pendingCasinoResolve = null;
                    }
                }

                if (data.action === 'CASINO_FORCED') {
                    alert("Opponent sacrificed a piece to FORCE the casino open!");
                    this.game.showArcadeHub();
                }

                if (data.action === 'OPEN_CASINO_HUB') {
                    this.game.showArcadeHub();
                }
                // --- NEW: Live-Sync Casino Bets ---
                if (data.action === 'UPDATE_ROULETTE_BET') {
                    const bBetInput = document.getElementById('rl-b-bet');
                    if (bBetInput) {
                        bBetInput.value = data.data.bet;
                        document.getElementById('rl-b-type').value = data.data.type;
                        const numInput = document.getElementById('rl-b-num');
                        numInput.value = data.data.num;
                        numInput.style.display = data.data.type === 'single' ? 'inline-block' : 'none';
                    }
                }
                // Inside setupHostListeners() under GUEST_ACTION...
                if (data.action === 'UPDATE_HORSE_BET') {
                    const bBetInput = document.getElementById('hr-b-bet');
                    if (bBetInput) {
                        bBetInput.value = data.data.bet;
                        document.getElementById('hr-b-type').value = data.data.type;
                        document.getElementById('hr-b-horse').value = data.data.horse;
                    }
                }
                // --- NEW: Blackjack Networking ---
                if (data.action === 'UPDATE_BLACKJACK_BET') {
                    const bBetInput = document.getElementById('bj-b-bet');
                    if (bBetInput) bBetInput.value = data.data.bet;
                }
                if (data.action === 'BLACKJACK_COMMAND') {
                    // When Guest clicks Hit/Stand, trigger the click on the Host's hidden UI!
                    const btn = document.getElementById(`bj-${data.data.command}`);
                    if (btn) btn.click();
                }
                if (data.action === 'ABILITY_CONVERT') {
                    const piece = this.game.board.getPiece(data.data);
                    if (piece) piece.color = 'black';
                    this.game.updateUI();
                    this.broadcastState();
                }
                if (data.action === 'ABILITY_SACRIFICE') {
                    this.game.board.setPiece(data.data, null);
                    this.game.removeAllPieces(PIECE_TYPES.ROOK, 'white');
                    this.game.updateUI();
                    this.broadcastState();
                }
                if (data.action === 'ABILITY_JOB') {
                    const piece = this.game.board.getPiece(data.data);
                    if (piece) piece.immobileTurns = 3;
                    this.game.updateUI();
                    this.broadcastState();
                }
                if (data.action === 'ABILITY_KILL') {
                    this.game.audio.kill.play().catch(e=>console.log(e));
                    this.game.board.setPiece(data.data, null);
                    this.game.updateUI();
                    this.broadcastState();
                }
                if (data.action === 'SYNC_INVENTORY_USE') {
                    if (data.data === 'nuke') this.game.placeNuke();
                    if (data.data === 'lebron') this.game.placeLeBron();
                }
                // --- NEW: Receive placement coordinates from Guest ---
                if (data.action === 'PLACEMENT_CHOSEN') {
                    if (this.pendingPlacementResolve) {
                        this.pendingPlacementResolve(data.data); // <-- FIX: Removed .coords
                        this.pendingPlacementResolve = null; // Clear the waiting state
                        setTimeout(() => { this.broadcastState(); }, 500); // Sync the new board
                    }
                }
                
                if (data.action === 'BAR_PLACEMENT') {
                    // Host verifies and executes the Guest's drag-and-drop
                    if (this.game.currentTurn === 'white') return; 
                    if (this.game.pieceBar.black[data.data.pieceType] > 0) {
                        this.game.pieceBar.black[data.data.pieceType]--;
                        
                        // Map the string to the actual class
                        const PieceClass = this.game.getPieceClass(data.data.pieceType); 
                        if (PieceClass) {
                            this.game.board.setPiece(data.data.coords, new PieceClass('black'));
                            this.game.updateUI();
                            this.broadcastState();
                        }
                    }
                }
                if (data.action === 'SELL_PIECE') {
                    this.game.board.setPiece(data.data.position, null);
                    this.game.rage[this.game.currentTurn] += data.data.value;
                    this.game.updateRageDisplay();
                    this.game.updateUI();
                    this.broadcastState();
                }
                
                if (data.action === 'REQUEST_TAKEBACK') {
                    this.game.attemptTakeback(); // Host still processes old requests as a fallback
                }
                if (data.action === 'SYNC_DICE_ROLL') {
                    this.game.rollForPromotion(data.data);
                }
                if (data.action === 'SYNC_TAKEBACK_ROLL') {
                    this.game.attemptTakeback(data.data);
                }

                setTimeout(() => { this.broadcastState(); }, 1500);
            }
        });
    }

    setupGuestListeners() {
        let guestHasStarted = false; 
        console.log("🟢 GUEST: Network ears are open. Waiting for Host data...");

        this.connection.on('data', (data) => {
            console.log("🟢 GUEST: Received data packet from Host ->", data.type);

            if (data.type === 'SYNC_STATE') {
                if (!guestHasStarted) {
                    console.log("🟢 GUEST: Switching to Board Screen!");
                    
                    // --- FIX: Disable Auto-Flip and force Black perspective ---
                    this.game.settings.autoFlip = false;
                    const boardElement = document.querySelector('.board');
                    if (boardElement) boardElement.classList.add('flipped');
                    
                    this.game.startGame(); 
                    guestHasStarted = true;
                    document.getElementById('connection-status').textContent = "Game Started!";
                }
                
                // Wrap the import in an error catcher!
                try {
                    console.log("🟢 GUEST: Attempting to build the board...");
                    this.game.importState(data.stateData);
                    console.log("🟢 GUEST: Board built successfully!");
                } catch (error) {
                    console.error("🚨 CRITICAL GUEST CRASH DURING IMPORT:", error);
                }
            }
            if (data.action === 'REQUEST_PROMOTION') {
                    this.game.showPromotionDialog('black').then(piece => {
                        this.network.sendAction('PROMOTION_CHOSEN', piece.type);
                    });
                }
            // ... (Keep the rest of your if (data.type === 'HOST_ACTION') block exactly as it is below this line)
            
            if (data.type === 'HOST_ACTION') {
                // --- NEW: Audio Sync Listener ---
                if (data.action === 'PLAY_SOUND') {
                    if (this.game.audio[data.data]) {
                        this.game.audio[data.data].currentTime = 0;
                        this.game.audio[data.data].play().catch(e => console.log('Guest Audio Error:', e));
                    }
                }
                // ADD THESE TWO SYNC LISTENERS:
                if (data.action === 'PLAY_BLOOD_EFFECT') {
                    this.game.createBloodEffect(data.data);
                }
                if (data.action === 'ANIMATE_NUKE') {
                    this.game.animateNukeExplosion(data.data.x, data.data.y);
                }
                if (data.action === 'ANIMATE_LEBRON') {
                    this.game.animateLeBron(data.data.y);
                }
                if (data.action === 'REQUEST_FREDDY_CONVERSION') {
                    this.game.showFreddyConversionDialog(data.data, 'black');
                }
                
                if (data.action === 'PLAY_ROULETTE') {
                    this.game.playInteractiveRoulette(data.data.wBet, data.data.wType, data.data.wNum, data.data.bBet, data.data.bType, data.data.bNum, data.data.winIndex);
                }
                if (data.action === 'PLAY_HORSE_RACE') {
                    this.game.playInteractiveHorseRacing(data.data.wBet, data.data.wType, data.data.wHorse, data.data.bBet, data.data.bType, data.data.bHorse, data.data.rngPool);
                }
                if (data.action === 'SYNC_BLACKJACK_UI') {
                    this.game.renderGuestBlackjackUI(data.data);
                }
                if (data.action === 'REQUEST_PLACEMENT') {
                    if (data.data.type === 'impostor') this.game.placeImpostor();
                    if (data.data.type === 'mega_knight') this.game.placeMegaKnight();
                    if (data.data.type === 'homeless') this.game.placeHomelessMan();
                    if (data.data.type === 'cucaracha') this.game.placeLaCucaracha();
                    if (data.data.type === 'mexican') this.game.placeMexican();
                    if (data.data.type === 'freddy') this.game.placeFreddyFazbear();
                    if (data.data.type === 'baby') this.game.placeTheBaby();
                    if (data.data.type === 'waifu') this.game.placeWaifu();
                    if (data.data.type === 'wall') this.game.placeWall();
                    if (data.data.type === 'saul') this.game.placeSaulGoodman();
                    if (data.data.type === 'pawn') this.game.placePawnForRollOfTwo();
                }
                if (data.action === 'TOGGLE_DEBUG') {
                    this.game.opponentDebugMode = data.data;
                    this.game.updateDebugMarker();
                }
                if (data.action === 'REQUEST_CASINO') {
                    const dialog = document.createElement('div');
                    dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #222; color: #fff; padding: 30px; border-radius: 15px; box-shadow: 0 0 40px #9C27B0; z-index: 6000; text-align: center; font-family: Arial, sans-serif; width: 400px; border: 4px solid #9C27B0;`;
                    dialog.innerHTML = `
                        <h2 style="color: #E1BEE7; margin-bottom: 15px;">🕹️ CASINO INVITE 🕹️</h2>
                        <p style="font-size: 18px; margin-bottom: 25px;">Your opponent wants to visit the Casino.<br><br>Do you accept so you can BOTH play?</p>
                        <div style="display: flex; justify-content: center; gap: 20px;">
                            <button id="arc-accept" style="padding: 12px 24px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Accept</button>
                            <button id="arc-deny" style="padding: 12px 24px; background: #f44336; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Deny</button>
                        </div>`;
                    document.body.appendChild(dialog);
                    document.getElementById('arc-accept').onclick = () => { 
                        dialog.remove(); 
                        if (this.isHost) this.sendHostAction('CASINO_RESPONSE', true);
                        else this.sendAction('CASINO_RESPONSE', true);
                    };
                    document.getElementById('arc-deny').onclick = () => { 
                        dialog.remove(); 
                        if (this.isHost) this.sendHostAction('CASINO_RESPONSE', false);
                        else this.sendAction('CASINO_RESPONSE', false);
                    };
                }
                if (data.action === 'START_MINIGAME') {
                    if (data.data === 'blackjack') this.game.openBlackjackLobby();
                    if (data.data === 'roulette') this.game.openRouletteLobby();
                    if (data.data === 'horse') this.game.openHorseLobby();
                }
                if (data.action === 'SYNC_DICE_ROLL') {
                    this.game.rollForPromotion(data.data);
                }
                if (data.action === 'SYNC_TAKEBACK_ROLL') {
                    this.game.attemptTakeback(data.data);
                }
                // (Inside setupGuestListeners, under HOST_ACTION)

                // Sync Horse Racing
                if (data.action === 'UPDATE_HORSE_BET') {
                    const prefix = this.isHost ? 'hr-b' : 'hr-w';
                    const betInput = document.getElementById(`${prefix}-bet`);
                    if (betInput) {
                        betInput.value = data.data.bet;
                        document.getElementById(`${prefix}-type`).value = data.data.type;
                        document.getElementById(`${prefix}-horse`).value = data.data.horse;
                    }
                }

                // Sync Blackjack
                if (data.action === 'UPDATE_BLACKJACK_BET') {
                    const prefix = this.isHost ? 'bj-b' : 'bj-w';
                    const betInput = document.getElementById(`${prefix}-bet`);
                    if (betInput) betInput.value = data.data.bet;
                }

                if (data.action === 'UPDATE_ROULETTE_BET') {
                    const prefix = this.isHost ? 'rl-b' : 'rl-w'; // Host updates Black's UI, Guest updates White's UI
                    const betInput = document.getElementById(`${prefix}-bet`);
                    if (betInput) {
                        betInput.value = data.data.bet;
                        document.getElementById(`${prefix}-type`).value = data.data.type;
                        const numInput = document.getElementById(`${prefix}-num`);
                        numInput.value = data.data.num;
                        numInput.style.display = data.data.type === 'single' ? 'inline-block' : 'none';
                    }
                }
                
                if (data.action === 'CASINO_RESPONSE') {
                    if (this.game.network.pendingCasinoResolve) {
                        this.game.network.pendingCasinoResolve(data.data);
                        this.game.network.pendingCasinoResolve = null;
                    }
                }

                if (data.action === 'CASINO_FORCED') {
                    alert("Opponent sacrificed a piece to FORCE the casino open!");
                    this.game.showArcadeHub();
                }

                if (data.action === 'OPEN_CASINO_HUB') {
                    this.game.showArcadeHub();
                }
            }

        });
    }

    // --- NEW: Host sends specific animations to Guest ---
    sendHostAction(actionName, data = null) {
        if (this.isHost && this.connection) {
            this.connection.send({
                type: 'HOST_ACTION',
                action: actionName,
                data: data
            });
        }
    }

    // Host sends the exact board state to the Guest using your existing export logic
    broadcastState() {
        if (this.isHost && this.connection) {
            this.game.exportState(true); // <-- Pass 'true' to make it silent!
            const stateString = document.getElementById('export-text').value; 
            this.connection.send({
                type: 'SYNC_STATE',
                stateData: stateString
            });
        }
    }

    // Guest sends a click coordinate to the Host
    sendClick(position) {
        if (!this.isHost && this.connection) {
            this.connection.send({
                type: 'GUEST_CLICK',
                position: position
            });
        }
    }
    // Guest sends a specific command to the Host
    sendAction(actionName, data = null) {
        if (!this.isHost && this.connection) {
            this.connection.send({
                type: 'GUEST_ACTION',
                action: actionName,
                data: data
            });
        }
    }
}
const PIECE_TYPES = {
    KING: 'king', QUEEN: 'queen', ROOK: 'rook', BISHOP: 'bishop', KNIGHT: 'knight', PAWN: 'pawn',
    MEGA_KNIGHT: 'mega_knight', MUSKETEER: 'musketeer', HOMELESS_MAN: 'homeless_man',
    MEXICAN: 'mexican', LA_CUCARACHA: 'la_cucaracha', NUKE: 'nuke', FREDDY_FAZBEAR: 'freddy_fazbear',
    ROYAL_GHOST: 'royal_ghost', BABY: 'baby', WALL: 'wall',
    IRS_AGENT: 'irs_agent', WAIFU: 'waifu', SAUL_GOODMAN: 'saul_goodman', IMPOSTOR: 'impostor' // Add this to the end
}; // <-- NEW PIECES

const COLORS = { WHITE: 'white', BLACK: 'black' };

const PIECE_SYMBOLS = {
    [COLORS.WHITE]: {
        [PIECE_TYPES.KING]: '♔', [PIECE_TYPES.QUEEN]: '♕', [PIECE_TYPES.ROOK]: '♖', [PIECE_TYPES.BISHOP]: '♗',
        [PIECE_TYPES.KNIGHT]: '♘', [PIECE_TYPES.MEGA_KNIGHT]: 'M', [PIECE_TYPES.MUSKETEER]: 'm',
        [PIECE_TYPES.PAWN]: '♙', [PIECE_TYPES.HOMELESS_MAN]: 'H', [PIECE_TYPES.MEXICAN]: 'X',
        [PIECE_TYPES.LA_CUCARACHA]: 'C', [PIECE_TYPES.NUKE]: 'N', [PIECE_TYPES.FREDDY_FAZBEAR]: 'F',
        [PIECE_TYPES.ROYAL_GHOST]: 'G', [PIECE_TYPES.BABY]: '👶', [PIECE_TYPES.WALL]: '🧱',
        [PIECE_TYPES.IRS_AGENT]: 'I', [PIECE_TYPES.WAIFU]: 'W', [PIECE_TYPES.SAUL_GOODMAN]: 'S', [PIECE_TYPES.IMPOSTOR]: 'ඞ'
    },
    [COLORS.BLACK]: {
        [PIECE_TYPES.KING]: '♚', [PIECE_TYPES.QUEEN]: '♛', [PIECE_TYPES.ROOK]: '♜', [PIECE_TYPES.BISHOP]: '♝',
        [PIECE_TYPES.KNIGHT]: '♞', [PIECE_TYPES.MEGA_KNIGHT]: 'M', [PIECE_TYPES.MUSKETEER]: 'm',
        [PIECE_TYPES.PAWN]: '♟', [PIECE_TYPES.HOMELESS_MAN]: 'H', [PIECE_TYPES.MEXICAN]: 'X',
        [PIECE_TYPES.LA_CUCARACHA]: 'C', [PIECE_TYPES.NUKE]: 'N', [PIECE_TYPES.FREDDY_FAZBEAR]: 'F',
        [PIECE_TYPES.ROYAL_GHOST]: 'G', [PIECE_TYPES.BABY]: '👶', [PIECE_TYPES.WALL]: '🧱',
        [PIECE_TYPES.IRS_AGENT]: 'I', [PIECE_TYPES.WAIFU]: 'W', [PIECE_TYPES.SAUL_GOODMAN]: 'S', [PIECE_TYPES.IMPOSTOR]: 'ඞ'
    }
};

// Chess openings database
const CHESS_OPENINGS = {
    // Early recognition openings (1-2 turns)
    // All possible first moves (20 openings)
    "King's Pawn Opening": ["e2-e4"],
    "Queen's Pawn Opening": ["d2-d4"],
    "English Opening": ["c2-c4"],
    "Reti Opening": ["Ng1-f3"],
    "Bird's Opening": ["f2-f4"],
    "Larsen Opening": ["b2-b3"],
    "King's Fianchetto Opening": ["g2-g3"],
    "Sokolsky Opening": ["b2-b4"],
    "Saragossa Opening": ["c2-c3"],
    "Mieses Opening": ["d2-d3"],
    "Anderssen's Opening": ["a2-a3"],
    "Ware Opening": ["a2-a4"],
    "Grob's Attack": ["g2-g4"],
    "Clemenz Opening": ["h2-h3"],
    "Van Geet Opening": ["Nb1-c3"],
    "Hungarian Opening": ["g2-g3", "Bf1-g2", "e2-e4"],
    "Valencia Opening": ["d2-d3", "Bf1-e2"],
    "Napoleon Opening": ["e2-e4", "e7-e5", "Qd1-f3"],
    "Deprez Opening": ["h2-h4"],

    // Common openings for 2-3 moves
    "Open Game": ["e2-e4", "e7-e5"],
    "King's Knight Opening": ["e2-e4", "e7-e5", "Ng1-f3"],
    "Queen's Knight Opening": ["e2-e4", "e7-e5", "Nb1-c3"],
    "Bishop's Opening": ["e2-e4", "e7-e5", "Bf1-c4"],
    "King's Gambit": ["e2-e4", "e7-e5", "f2-f4"],
    "Damiano Defense": ["e2-e4", "e7-e5", "Ng1-f3", "f7-f6"],
    "Closed Game": ["d2-d4", "d7-d5"],
    "Indian Game": ["d2-d4", "Ng8-f6"],
    "Sicilian Defense": ["e2-e4", "c7-c5"],
    "French Defense": ["e2-e4", "e7-e6"],
    "Caro-Kann Defense": ["e2-e4", "c7-c6"],
    "Pirc Defense": ["e2-e4", "d7-d6"],
    "Alekhine's Defense": ["e2-e4", "Ng8-f6"],
    "Scandinavian Defense": ["e2-e4", "d7-d5"],
    "Queen's Gambit": ["d2-d4", "d7-d5", "c2-c4"],
    "King's Indian Defense": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6"],
    "Nimzo-Indian Defense": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "Nb1-c3", "Bf8-b4"],
    "English Opening": ["c2-c4"],
    "Dutch Defense": ["d2-d4", "f7-f5"],
    "Benoni Defense": ["d2-d4", "c7-c5"],
    "Grünfeld Defense": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "d7-d5"],
    "Catalan Opening": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "g2-g3"],
    "Slav Defense": ["d2-d4", "d7-d5", "c2-c4", "c7-c6"],
    "Sicilian Defense - Alapin Variation": ["e2-e4", "c7-c5", "c2-c3"],
    "Sicilian Defense - Moscow Variation": ["e2-e4", "c7-c5", "Ng1-f3", "d7-d6", "Bf1-b5+", "Nb8-d7"],
    "French Defense - Exchange Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "e4xd5"],
    "French Defense - Classical Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "Nb1-c3", "Ng8-f6"],
    "Caro-Kann Defense - Exchange Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "e4xd5", "c6xd5"],
    "Caro-Kann Defense - Fantasy Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "Nb1-c3", "d5xe4", "Bc4"],
    "Queen's Gambit Declined": ["d2-d4", "d7-d5", "c2-c4", "e7-e6"],
    "Queen's Gambit Declined - Orthodox Defense": ["d2-d4", "d7-d5", "c2-c4", "e7-e6", "Nb1-c3", "Ng8-f6", "Bg5-h4"],
    "Queen's Gambit Declined - Slav Defense": ["d2-d4", "d7-d5", "c2-c4", "c7-c6"],
    "King's Indian Defense - Classical Variation": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "Bf8-g7", "e2-e4", "d7-d6", "Ng1-f3", "O-O"],
    "King's Indian Defense - Sämisch Variation": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "Bf8-g7", "e2-e4", "d7-d6", "f2-f3"],
    "Nimzo-Indian Defense - Classical Variation": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "Nb1-c3", "Bf8-b4", "Qd1-c2"],
    "Nimzo-Indian Defense - Leningrad Variation": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "Nb1-c3", "Bf8-b4", "Bg5-h4"],
    "English Opening - Symmetrical Variation": ["c2-c4", "c7-c5"],
    "English Opening - King's English Variation": ["c2-c4", "e7-e5"],
    "Dutch Defense - Leningrad Variation": ["d2-d4", "f7-f5", "g2-g3", "Ng8-f6", "Bf1-g2", "g7-g6"],
    "Benoni Defense - Classical Variation": ["d2-d4", "c7-c5", "d4-d5", "Ng8-f6", "c2-c4", "e7-e6"],
    "Grünfeld Defense - Exchange Variation": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "d7-d5", "c4xd5", "Nxd5", "e2-e4"],
    "Catalan Opening - Open Variation": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "g2-g3", "d7-d5", "Bf1-g2", "d5xc4"],
    "Slav Defense - Exchange Variation": ["d2-d4", "d7-d5", "c2-c4", "c7-c6", "c4xd5", "c6xd5"],

    // Uncommon openings for 2-3 moves
    "Dunst Opening": ["Nb1-c3", "e7-e5"],
    "Hippopotamus Defense": ["b7-b6"],
    "Goldsmith Defense": ["b7-b6", "e2-e4"],
    "Borg Defense": ["g7-g5"],
    "Corn Stalk Defense": ["a7-a5"],
    "Benoni Defense": ["d2-d4", "c7-c5"],
    "Czech Benoni Defense": ["d2-d4", "c7-c5", "d4-d5"],
    "Snake Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e5"],
    "Old Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e6"],
    "Modern Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e6", "Nb1-c3", "e6xd5", "Nxd5"],
    "Trompowsky Attack": ["d2-d4", "Ng8-f6", "Bf1-g5"],
    "Torre Attack": ["d2-d4", "Ng8-f6", "Nf3-g3", "g7-g6", "Bf1-g2", "Bf8-g7"],
    "London System": ["d2-d4", "Ng8-f6", "Nf3-g3", "Bf8-f5", "Bf1-f4"],
    "Colle System": ["d2-d4", "d7-d5", "Nf3-g3", "Ng8-f6", "e2-e3"],
    "Stonewall Attack": ["d2-d4", "d7-d5", "e2-e3", "Ng8-f6", "Bf1-d3", "c7-c5", "c2-c3"],
    "Black Knights' Tango": ["e2-e4", "Nb8-c6", "Ng1-f3"],
    "Nimzowitsch Defense": ["e2-e4", "Nb8-c6"],
    "Chigorin Defense": ["d2-d4", "d7-d5", "c2-c4", "Nb8-c6"],
    "Blackmar-Diemer Gambit": ["d2-d4", "d7-d5", "e2-e4", "d5xe4", "Nb1-c3", "Ng8-f6", "f2-f3", "e4xf3", "Ng1xf3"],
    "Falkbeer Counter-Gambit": ["e2-e4", "e7-e5", "f2-f4", "d7-d5"],
    "Latvian Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "f7-f5"],
    "Philidor Defense": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6"],
    "Elephant Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6", "Bc4-f7+", "Ke8xf7", "Nf3xe5+", "d6xe5", "Qd1-h5+", "g7-g6", "Qh5xe5"],
    "Danish Gambit": ["e2-e4", "e7-e5", "d2-d4", "e5xd4", "c2-c3", "d4xc3", "Bf1-c4", "c3xb2", "Bc1xb2"],
    "Halloween Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Nb1-c3", "Ng8-f6", "Nxe5"],
    "Fried Liver Attack": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-c4", "Ng8-f6", "Ng5-d5", "Nxe4", "Bc4xf7+"],
    "Traxler Counterattack": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-c4", "Ng8-f6", "Ng5-c6", "dxc6", "Bc4xf7+", "Ke8xf7", "Qd1-d5+", "e6-e6", "Qd5xe5"],
    "Hippopotamus Defense": ["b7-b6"],
    "Goldsmith Defense": ["b7-b6", "e2-e4"],
    "Borg Defense": ["g7-g5"],
    "Corn Stalk Defense": ["a7-a5"],
    "Benoni Defense": ["d2-d4", "c7-c5"],
    "Czech Benoni Defense": ["d2-d4", "c7-c5", "d4-d5"],
    "Snake Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e5"],
    "Old Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e6"],
    "Modern Benoni Defense": ["d2-d4", "c7-c5", "d4-d5", "e7-e6", "Nb1-c3", "e6xd5", "Nxd5"],
    "Trompowsky Attack": ["d2-d4", "Ng8-f6", "Bf1-g5"],
    "Torre Attack": ["d2-d4", "Ng8-f6", "Nf3-g3", "g7-g6", "Bf1-g2", "Bf8-g7"],
    "London System": ["d2-d4", "Ng8-f6", "Nf3-g3", "Bf8-f5", "Bf1-f4"],
    "Colle System": ["d2-d4", "d7-d5", "Nf3-g3", "Ng8-f6", "e2-e3"],
    "Stonewall Attack": ["d2-d4", "d7-d5", "e2-e3", "Ng8-f6", "Bf1-d3", "c7-c5", "c2-c3"],
    "Black Knights' Tango": ["e2-e4", "Nb8-c6", "Ng1-f3"],
    "Nimzowitsch Defense": ["e2-e4", "Nb8-c6"],
    "Chigorin Defense": ["d2-d4", "d7-d5", "c2-c4", "Nb8-c6"],
    "Blackmar-Diemer Gambit": ["d2-d4", "d7-d5", "e2-e4", "d5xe4", "Nb1-c3", "Ng8-f6", "f2-f3", "e4xf3", "Ng1xf3"],
    "Falkbeer Counter-Gambit": ["e2-e4", "e7-e5", "f2-f4", "d7-d5"],
    "Latvian Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "f7-f5"],
    "Philidor Defense": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6"],
    "Elephant Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6", "Bc4-f7+", "Ke8xf7", "Nf3xe5+", "d6xe5", "Qd1-h5+", "g7-g6", "Qd1-h5+", "g7-g6", "Qh5xe5"],
    "Danish Gambit": ["e2-e4", "e7-e5", "d2-d4", "e5xd4", "c2-c3", "d4xc3", "Bf1-c4", "c3xb2", "Bc1xb2"],
    "Halloween Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Nb1-c3", "Ng8-f6", "Nxe5"],
    "Fried Liver Attack": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-c4", "Ng8-f6", "Ng5-d5", "Nxe4", "Bc4xf7+"],
    "Traxler Counterattack": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-c4", "Ng8-f6", "Ng5-c6", "dxc6", "Bc4xf7+", "Ke8xf7", "Qd1-d5+", "e6-e6", "Qd5xe5"],
    "Dutch Defense": ["d2-d4", "f7-f5"],

    // Other Openings
    "French Defense": ["e2-e4", "e7-e6"],
    "French Defense - Advance Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "e4-e5"],
    "Caro-Kann Defense": ["e2-e4", "c7-c6"],
    "Pirc Defense": ["e2-e4", "d7-d6", "d2-d4", "Ng8-f6", "Nb1-c3", "Bf8-g7"],
    "Alekhine's Defense": ["e2-e4", "Ng8-f6"],
    "Scandinavian Defense": ["e2-e4", "d7-d5"],
    "Benoni Defense": ["d2-d4", "c7-c5"],
    "Grünfeld Defense": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "d7-d5"],
    "Reti Opening": ["Ng1-f3", "d7-d5", "c2-c4"],
    "London System": ["d2-d4", "Ng8-f6", "Nf3-g3", "Bf8-f5", "Bf1-f4"],
    "Trompowsky Attack": ["d2-d4", "Ng8-f6", "Bf1-g5"],
    "Bird's Opening": ["f2-f4"],
    "Nimzowitsch-Larsen Attack": ["b2-b3"],

    // Additional complex openings requiring 6-8 moves
    // Ruy Lopez (Spanish Opening) - Main transpositions
    "Ruy Lopez": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5"],
    "Ruy Lopez": ["e2-e4", "e7-e5", "Bf1-b5", "Nb8-c6", "Ng1-f3"], // Bishop first
    "Ruy Lopez - Morphy Defense": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6"],
    "Ruy Lopez - Steinitz Defense": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "d7-d6"],
    "Ruy Lopez - Berlin Defense": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "Ng8-f6"],
    "Ruy Lopez - Anti-Marshall": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "Ng8-f6"],
    "Ruy Lopez - Zaitsev Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "b7xa6", "O-O", "d7-d6"],
    "Ruy Lopez - Breyer Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "b7xa6", "O-O", "Bc8-b7"],
    "Ruy Lopez - Arkhangelsk Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "b7xa6", "d2-d3"],
    "Ruy Lopez - Smyslov Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "Ng8-f6", "O-O", "d7-d6"],
    "Sicilian Defense - Paulsen Variation": ["e2-e4", "c7-c5", "Ng1-f3", "e7-e6", "d2-d4", "c5xd4", "Nxd4", "a7-a6"],
    "Sicilian Defense - Taimanov Variation": ["e2-e4", "c7-c5", "Ng1-f3", "e7-e6", "d2-d4", "c5xd4", "Nxd4", "Ng8-c6"],
    "Sicilian Defense - Richter-Rauzer Variation": ["e2-e4", "c7-c5", "Ng1-f3", "d7-d6", "d2-d4", "c5xd4", "Nxd4", "Ng8-f6", "Nb1-c3", "Nb8-c6"],
    "Sicilian Defense - Kalashnikov Variation": ["e2-e4", "c7-c5", "Ng1-f3", "d7-d6", "d2-d4", "c5xd4", "Nxd4", "Ng8-f6", "Nb1-c3", "Bf8-b4"],
    "French Defense - Tarrasch Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "Nb1-c3", "Ng8-f6", "Bg5-h4"],
    "French Defense - Winawer Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "Nb1-c3", "Bf8-b4", "e4xd5", "e6xd5"],
    "French Defense - Classical Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "Nb1-c3", "Ng8-f6", "e4xd5", "e6xd5"],
    "French Defense - Rubinstein Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "Nb1-c3", "d5xe4", "Nxe4", "Bf8-d6"],
    "Caro-Kann Defense - Advance Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "e4-e5", "Bc8-f5", "Nb1-c3", "e7-e6"],
    "Caro-Kann Defense - Panov-Botvinnik Attack": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "e4xd5", "c6xd5", "c2-c4", "Ng8-f6", "Nb1-c3", "Nb8-c6"],
    "Caro-Kann Defense - Classical Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "Nb1-c3", "d5xe4", "Nxe4", "Bf8-f5"],
    "Old Indian Defense": ["d2-d4", "Ng8-f6", "c2-c4", "d7-d6", "Ng1-f3", "Bf8-f5", "Nb1-c3", "Nb8-bd7"],
    "Budapest Gambit": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e5", "d4xe5", "Ng4-e4", "Bf1-f4", "Nb8-c6"],
    "Benko Gambit": ["d2-d4", "Ng8-f6", "c2-c4", "c7-c5", "d4-d5", "b7-b5", "c4xb5", "a7-a6", "b5xa6", "Bc8xa6"],
    "Philidor Defense": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6", "d2-d4", "Ng8-f6", "Nb1-c3", "Nb8-bd7"],
    "Petroff Defense": ["e2-e4", "e7-e5", "Ng1-f3", "Ng8-f6", "Nxe5", "d7-d6", "Nf3-d4", "Nxe4", "Qd1-e2"],
    "Scotch Game - Classical Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "d2-d4", "e5xd4", "Nxd4", "Bc8-c5", "Nxc6", "Qd8-f6"],
    "Evans Gambit": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-c4", "Bc8-c5", "b2-b4", "Bc5xb4", "c2-c3", "Bb4-a5"],
    "Danish Gambit": ["e2-e4", "e7-e5", "d2-d4", "e5xd4", "c2-c3", "d4xc3", "Bf1-c4", "c3xb2", "Bc1xb2"],
    "Blackmar-Diemer Gambit": ["d2-d4", "d7-d5", "e2-e4", "d5xe4", "Nb1-c3", "Ng8-f6", "f2-f3", "e4xf3", "Ng1xf3"],

    // Additional major openings requiring 6-8+ moves
    "Queen's Gambit - Orthodox Defense": ["d2-d4", "d7-d5", "c2-c4", "e7-e6", "Nb1-c3", "Ng8-f6", "Bg5-h4"],
    "Queen's Gambit - Tarrasch Defense": ["d2-d4", "d7-d5", "c2-c4", "e7-e6", "Nb1-c3", "c7-c5", "c4xd5", "e6xd5"],
    "King's Indian Defense - Fianchetto Variation": ["d2-d4", "Ng8-f6", "c2-c4", "g7-g6", "Nb1-c3", "Bf8-g7", "g2-g3", "O-O", "Bg2-d7"],
    "Nimzo-Indian Defense - Rubinstein Variation": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "Nb1-c3", "Bf8-b4", "Qd1-c2", "O-O", "a2-a3", "Bb4xc3+", "Qc2xc3"],
    "Sicilian Defense - Accelerated Dragon": ["e2-e4", "c7-c5", "Ng1-f3", "Nb8-c6", "d2-d4", "c5xd4", "Nxd4", "g7-g6", "Nb1-c3", "Bf8-g7"],
    "Sicilian Defense - Maroczy Bind": ["e2-e4", "c7-c5", "Ng1-f3", "Nb8-c6", "d2-d4", "c5xd4", "Nxd4", "g7-g6", "c2-c4"],
    "Ruy Lopez - Arkhangelsk Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "b7xa6", "d2-d3"],
    "Ruy Lopez - Smyslov Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Bf1-b5", "a7-a6", "Ba5xa6", "Ng8-f6", "O-O", "d7-d6"],
    "French Defense - Exchange Variation": ["e2-e4", "e7-e6", "d2-d4", "d7-d5", "e4xd5", "e6xd5", "Ng1-f3", "Ng8-f6", "Bf1-d3"],
    "Caro-Kann Defense - Tartakower Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "Nb1-c3", "d5xe4", "Nxe4", "Ng8-f6", "Nxf6+", "g7xf6"],
    "Caro-Kann Defense - Bronstein-Larsen Variation": ["e2-e4", "c7-c6", "d2-d4", "d7-d5", "Nb1-c3", "d5xe4", "Nxe4", "Nb8-d7", "Ng1-f3", "Ng8-f6"],
    "English Opening - Symmetrical Variation": ["c2-c4", "c7-c5", "Ng1-f3", "Ng8-f6", "Nb1-c3", "Nb8-c6", "g2-g3", "g7-g6"],
    "English Opening - Anglo-Indian Defense": ["c2-c4", "Ng8-f6", "Nb1-c3", "d7-d5", "c4xd5", "Nxd5", "Ng1-f3", "Nb8-c6", "d2-d4"],
    "Reti Opening - King's Indian Attack": ["Ng1-f3", "d7-d5", "c2-c4", "d5-d4", "e2-e3", "Nb8-c6", "e3xd4", "Nc6xd4", "Nxd4", "Qd8xd4"],
    "Catalan Opening - Closed Variation": ["d2-d4", "Ng8-f6", "c2-c4", "e7-e6", "g2-g3", "d7-d5", "Bf1-g2", "Bf8-e7", "Ng1-f3", "O-O"],
    "Slav Defense - Exchange Variation": ["d2-d4", "d7-d5", "c2-c4", "c7-c6", "c4xd5", "c6xd5", "Nb1-c3", "Ng8-f6", "Ng1-f3", "Nb8-c6"],
    "Dutch Defense - Leningrad Variation": ["d2-d4", "f7-f5", "g2-g3", "Ng8-f6", "Bf1-g2", "g7-g6", "Ng1-f3", "Bf8-g7", "O-O", "O-O"],
    "Benoni Defense - Modern Variation": ["d2-d4", "Ng8-f6", "c2-c4", "c7-c5", "d4-d5", "e7-e6", "Nb1-c3", "e6xd5", "c4xd5", "d7-d6"],
    "Pirc Defense - Classical Variation": ["e2-e4", "d7-d6", "d2-d4", "Ng8-f6", "Nb1-c3", "Bf8-g7", "f2-f4", "O-O", "Ng1-f3", "Nb8-c6"],
    "Alekhine's Defense - Four Pawns Attack": ["e2-e4", "Ng8-f6", "e4-e5", "Nf6-d5", "d2-d4", "d7-d6", "c2-c4", "Nd5-b6", "f2-f4"],
    "Scandinavian Defense - Modern Variation": ["e2-e4", "d7-d5", "e4xd5", "Ng8-f6", "d2-d4", "Nxd5", "Ng1-f3", "g7-g6", "Bf1-c4"],
    "Philidor Defense - Hanham Variation": ["e2-e4", "e7-e5", "Ng1-f3", "d7-d6", "d2-d4", "Ng8-f6", "Nb1-c3", "Nb8-bd7", "Bf1-c4", "Bc8-e7"],
    "Petroff Defense - Classical Variation": ["e2-e4", "e7-e5", "Ng1-f3", "Ng8-f6", "Nxe5", "d7-d6", "Nf3-d4", "Nxe4", "Qd1-e2", "Qd8-e7"],
    "Bongcloud Opening": ["e2-e4", "e7-e5", "Ke1-e2"],
    "Four Knights Game": ["e2-e4", "e7-e5", "Ng1-f3", "Nb8-c6", "Nb1-c3", "Ng8-f6"],
    "Four Knights Game": ["e2-e4", "e7-e5", "Nb1-c3", "Nb8-c6", "Ng1-f3", "Ng8-f6"],
    "Four Knights Game": ["e2-e4", "e7-e5", "Ng1-f3", "Ng8-f6", "Nb1-c3", "Nb8-c6"],
    "Four Knights Game": ["e2-e4", "e7-e5", "Nb1-c3", "Ng8-f6", "Ng1-f3", "Nb8-c6"]
};

class Piece {
    constructor(type, color) {
        this.type = type;
        this.color = color;
        this.hasMoved = false;
        this.immobileTurns = 0; // New property for Job Application
    }

    getSymbol() {
        return PIECE_SYMBOLS[this.color][this.type];
    }

    isOpponent(piece) {
        return piece && piece.color !== this.color;
    }

    canMove(from, to, board) {
        // This will be implemented for each piece type
        return false;
    }
}

class King extends Piece {
    constructor(color) {
        super(PIECE_TYPES.KING, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);

        // Normal king move
        if (dx <= 1 && dy <= 1 && (dx + dy > 0)) {
            return true;
        }

        // Castling
        if (dy === 0 && !this.hasMoved) {
            if (to.x === from.x + 2) { // Kingside castling
                const rook = board.getPiece({x: 7, y: from.y});
                if (rook && rook.type === PIECE_TYPES.ROOK && !rook.hasMoved &&
                    board.isPathClear(from, {x: 7, y: from.y})) {
                    return true;
                }
            } else if (to.x === from.x - 2) { // Queenside castling
                const rook = board.getPiece({x: 0, y: from.y});
                if (rook && rook.type === PIECE_TYPES.ROOK && !rook.hasMoved &&
                    board.isPathClear(from, {x: 0, y: from.y})) {
                    return true;
                }
            }
        }

        return false;
    }
}

class Queen extends Piece {
    constructor(color) {
        super(PIECE_TYPES.QUEEN, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        return (dx === dy) || (dx === 0 || dy === 0);
    }
}

class Rook extends Piece {
    constructor(color) {
        super(PIECE_TYPES.ROOK, color);
    }

    canMove(from, to, board) {
        return (to.x === from.x) || (to.y === from.y);
    }
}

class Bishop extends Piece {
    constructor(color) {
        super(PIECE_TYPES.BISHOP, color);
    }

    canMove(from, to, board, lastMove = null, game = null) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);

        // Normal bishop diagonal movement
        if (dx === dy) {
            return true;
        }

        // Enhanced bishop movement: can move 1 tile horizontally or vertically (player-specific)
        if (game && ((game.specialAbilities.bishopEnhancedWhite && this.color === COLORS.WHITE) ||
                     (game.specialAbilities.bishopEnhancedBlack && this.color === COLORS.BLACK))) {
            // Check for horizontal movement (same row, adjacent column)
            if (dy === 0 && dx === 1) {
                return true;
            }
            // Check for vertical movement (same column, adjacent row)
            if (dx === 0 && dy === 1) {
                return true;
            }
        }

        return false;
    }
}

class Knight extends Piece {
    constructor(color) {
        super(PIECE_TYPES.KNIGHT, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        return (dx === 2 && dy === 1) || (dx === 1 && dy === 2);
    }
}

class MegaKnight extends Piece {
    constructor(color) {
        super(PIECE_TYPES.MEGA_KNIGHT, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        return (dx === 2 && dy === 1) || (dx === 1 && dy === 2);
    }
}

class Musketeer extends Piece {
    constructor(color) {
        super(PIECE_TYPES.MUSKETEER, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        return dx === dy; // Musketeers move like bishops
    }
}

class HomelessMan extends Piece {
    constructor(color) {
        super(PIECE_TYPES.HOMELESS_MAN, color);
    }

    canMove(from, to, board) {
        // Homeless man cannot move - it's a stationary piece
        return false;
    }
}

class Mexican extends Piece {
    constructor(color) {
        super(PIECE_TYPES.MEXICAN, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);

        // Mexican can move 2 or 3 tiles in any direction (horizontal, vertical, diagonal)
        // Can jump over pieces (no path clearance check needed)

        // Check if movement is exactly 2 or 3 tiles in any direction
        if (dx === 0 && (dy === 2 || dy === 3)) {
            // Vertical movement (2 or 3 tiles up/down)
            return true;
        } else if (dy === 0 && (dx === 2 || dx === 3)) {
            // Horizontal movement (2 or 3 tiles left/right)
            return true;
        } else if (dx === dy && (dx === 2 || dx === 3)) {
            // Diagonal movement (2 or 3 tiles diagonal)
            return true;
        }

        return false;
    }
}

class LaCucaracha extends Piece {
    constructor(color) {
        super(PIECE_TYPES.LA_CUCARACHA, color);
    }

    canMove(from, to, board) {
        // La Cucaracha can move 1, 2, or 3 tiles in any direction (horizontal, vertical, diagonal)
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        
        // Can move 1, 2, or 3 tiles in any direction (horizontal, vertical, or diagonal)
        // Cannot jump over pieces (must check path clearance)
        
        // Check for valid movement distances
        const validDistance = (dx === 0 && (dy === 1 || dy === 2 || dy === 3)) ||  // Vertical
                             (dy === 0 && (dx === 1 || dx === 2 || dx === 3)) ||  // Horizontal
                             (dx === dy && (dx === 1 || dx === 2 || dx === 3));   // Diagonal

        if (!validDistance) {
            return false;
        }

        // Check path clearance for sliding moves
        return board.isPathClear(from, to);
    }
}

class Nuke extends Piece {
    constructor(color) {
        super(PIECE_TYPES.NUKE, color);
    }

    canMove(from, to, board) {
        // Nuke cannot move - it's only placed once and then explodes
        return false;
    }
}

class Pawn extends Piece {
    constructor(color) {
        super(PIECE_TYPES.PAWN, color);
    }

    canMove(from, to, board, lastMove = null, game = null) {
        const direction = this.color === COLORS.WHITE ? -1 : 1;
        const startRank = this.color === COLORS.WHITE ? 6 : 1;
        const enPassantRank = this.color === COLORS.WHITE ? 4 : 3;

        // Forward move
        if (to.x === from.x && to.y === from.y + direction) {
            return !board.getPiece(to);
        }

        // Double move from starting position
        if (to.x === from.x && to.y === from.y + 2 * direction && from.y === startRank) {
            return !board.getPiece(to) && !board.getPiece({x: from.x, y: from.y + direction});
        }

        // Capture diagonally
        if (Math.abs(to.x - from.x) === 1 && to.y === from.y + direction) {
            const targetPiece = board.getPiece(to);
            if (targetPiece && this.isOpponent(targetPiece)) {
                return true;
            }
            // En passant
            if (lastMove && lastMove.piece.type === PIECE_TYPES.PAWN &&
                lastMove.to.y === from.y && Math.abs(lastMove.to.x - from.x) === 1) {
                const opponentStartRank = lastMove.piece.color === COLORS.WHITE ? 6 : 1;
                const opponentEnPassantRank = lastMove.piece.color === COLORS.WHITE ? 4 : 3;
                if (lastMove.from.y === opponentStartRank && lastMove.to.y === opponentEnPassantRank &&
                    to.x === lastMove.to.x && to.y === lastMove.to.y + direction) {
                    return true;
                }
            }

            // Super En Passant: can kill any adjacent enemy piece diagonally forward
            if (game && ((this.color === COLORS.WHITE && game.specialAbilities.superEnPassantWhite) ||
                         (this.color === COLORS.BLACK && game.specialAbilities.superEnPassantBlack))) {
                const adjacentPiece = board.getPiece({x: to.x, y: from.y});
                if (adjacentPiece && this.isOpponent(adjacentPiece)) {
                    return true;
                }
            }
        }

        return false;
    }
}
class FreddyFazbear extends Piece {
    constructor(color) {
        super(PIECE_TYPES.FREDDY_FAZBEAR, color);
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);

        // 1. Check Direction: Horizontal, Vertical, or Diagonal
        const isStraight = (dx === 0 || dy === 0);
        const isDiagonal = (dx === dy);

        if (!isStraight && !isDiagonal) return false;

        // 2. Check Distance: 1 or 2 tiles
        const distance = Math.max(dx, dy);
        if (distance < 1 || distance > 2) return false;

        // 3. No Jumping
        if (!board.isPathClear(from, to)) return false;

        // 4. Passive Only: Cannot move directly onto ANY piece
        if (board.getPiece(to)) return false;

        return true;
    }
}

class RoyalGhost extends Piece {
    constructor(color) {
        super(PIECE_TYPES.ROYAL_GHOST, color); // <--- CORRECT (Type first, then Color)
        this.vulnerable = false; 
        this.lastKillTurn = -1; 
    }

    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);

        // 1. Check Direction: Horizontal, Vertical, or Diagonal
        const isStraight = (dx === 0 || dy === 0);
        const isDiagonal = (dx === dy);

        if (!isStraight && !isDiagonal) return false;

        // 2. Check Distance: 1 or 2 tiles
        const distance = Math.max(dx, dy);
        if (distance < 1 || distance > 2) return false;

        // 3. No Jumping
        if (!board.isPathClear(from, to)) return false;

        // Royal Ghost captures normally, so we allow landing on opponents
        return true;
    }
}
    class Baby extends Piece {
    constructor(color) {
        super(PIECE_TYPES.BABY, color);
    }

    canMove(from, to, board, lastMove = null, game = null) {
        // The Baby can only move to specific random targets generated for this turn
        if (game && game.currentBabyTargets) {
            return game.currentBabyTargets.some(t => t.x === to.x && t.y === to.y);
        }
        return false;
    }
}
class Wall extends Piece {
    constructor(color) {
        super(PIECE_TYPES.WALL, color);
    }
    canMove(from, to, board) {
        return false; // The Wall is stationary
    }
}
class IRSAgent extends Piece {
    constructor(color) {
        super(PIECE_TYPES.IRS_AGENT, color);
    }
    canMove(from, to, board) {
        return (to.x === from.x) || (to.y === from.y); // Moves like a rook
    }
}

class Waifu extends Piece {
    constructor(color) {
        super(PIECE_TYPES.WAIFU, color);
    }
    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        if (dx > 3 || dy > 3) return false; // Max 3 tiles
        return (dx === dy) || (dx === 0 || dy === 0); // Any direction
    }
}

class SaulGoodman extends Piece {
    constructor(color) {
        super(PIECE_TYPES.SAUL_GOODMAN, color);
        this.stationaryTurns = 0; // Tracks consecutive turns on the same square
    }
    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        if ((dx === 2 && dy === 1) || (dx === 1 && dy === 2)) {
            if (board.getPiece(to)) return false; // Saul cannot capture pieces
            return true;
        }
        return false;
    }
}

class Impostor extends Piece {
    constructor(color) {
        super(PIECE_TYPES.IMPOSTOR, color);
    }
    canMove(from, to, board) {
        const dx = Math.abs(to.x - from.x);
        const dy = Math.abs(to.y - from.y);
        const target = board.getPiece(to);
        
        if (!target) {
            return true; // "Venting" - can move to ANY empty square
        } else {
            // Captures exactly like a King (1 tile in any direction)
            return (dx <= 1 && dy <= 1);
        }
    }
}

class Board {
    constructor() {
        this.squares = Array(8).fill().map(() => Array(8).fill(null));
        this.initializeBoard();
    }

    initializeBoard() {
        // Place pawns
        for (let i = 0; i < 8; i++) {
            this.squares[1][i] = new Pawn(COLORS.BLACK);
            this.squares[6][i] = new Pawn(COLORS.WHITE);
        }

        // Place other pieces
        const pieceOrder = [Rook, Knight, Bishop, Queen, King, Bishop, Knight, Rook];
        for (let i = 0; i < 8; i++) {
            this.squares[0][i] = new pieceOrder[i](COLORS.BLACK);
            this.squares[7][i] = new pieceOrder[i](COLORS.WHITE);
        }
    }

    getPiece(position) {
        return this.squares[position.y][position.x];
    }

    setPiece(position, piece) {
        this.squares[position.y][position.x] = piece;
    }

    movePiece(from, to) {
        const piece = this.getPiece(from);
        this.setPiece(to, piece);
        this.setPiece(from, null);
        if (piece) {
            piece.hasMoved = true;
        }
    }

    isValidPosition(position) {
        return position.x >= 0 && position.x < 8 && position.y >= 0 && position.y < 8;
    }

    isPathClear(from, to) {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        const stepX = dx === 0 ? 0 : dx / Math.abs(dx);
        const stepY = dy === 0 ? 0 : dy / Math.abs(dy);

        for (let i = 1; i < steps; i++) {
            const checkPos = { x: from.x + stepX * i, y: from.y + stepY * i };
            if (this.getPiece(checkPos)) {
                return false;
            }
        }
        return true;
    }

// Convert board to simplified FEN string (Piece placement only)
    toFEN() {
        let fen = '';
        for (let y = 0; y < 8; y++) {
            let empty = 0;
            for (let x = 0; x < 8; x++) {
                const piece = this.squares[y][x];
                if (piece) {
                    if (empty > 0) {
                        fen += empty;
                        empty = 0;
                    }
                    // Map types to single letters
                    let symbol = '';
                    switch (piece.type) {
                        case PIECE_TYPES.KING: symbol = 'k'; break;
                        case PIECE_TYPES.QUEEN: symbol = 'q'; break;
                        case PIECE_TYPES.ROOK: symbol = 'r'; break;
                        case PIECE_TYPES.BISHOP: symbol = 'b'; break;
                        case PIECE_TYPES.KNIGHT: symbol = 'n'; break;
                        case PIECE_TYPES.PAWN: symbol = 'p'; break;
                        // For custom pieces, we use non-standard chars to ensure uniqueness
                        case PIECE_TYPES.MEGA_KNIGHT: symbol = 'm'; break;
                        case PIECE_TYPES.MUSKETEER: symbol = 'u'; break;
                        case PIECE_TYPES.HOMELESS_MAN: symbol = 'h'; break;
                        case PIECE_TYPES.MEXICAN: symbol = 'x'; break;
                        case PIECE_TYPES.LA_CUCARACHA: symbol = 'c'; break;
                        case PIECE_TYPES.NUKE: symbol = 'z'; break;
                        case PIECE_TYPES.FREDDY_FAZBEAR: symbol = 'f'; break;
                        case PIECE_TYPES.ROYAL_GHOST: symbol = 'g'; break;
                        default: symbol = '?';
                    }
                    if (piece.color === COLORS.WHITE) symbol = symbol.toUpperCase();
                    fen += symbol;
                } else {
                    empty++;
                }
            }
            if (empty > 0) fen += empty;
            if (y < 7) fen += '/';
        }
        return fen;
    }

    clone() {
        const newBoard = new Board();
        
        // --- FIX: Clear the automatically initialized starting pieces first! ---
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                newBoard.squares[y][x] = null;
            }
        }
        
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.squares[y][x];
                if (piece) {
                    newBoard.squares[y][x] = new piece.constructor(piece.color);
                    newBoard.squares[y][x].hasMoved = piece.hasMoved;
                    // --- Preserve custom states ---
                    if (piece.vulnerable !== undefined) {
                        newBoard.squares[y][x].vulnerable = piece.vulnerable;
                    }
                    if (piece.lastKillTurn !== undefined) {
                        newBoard.squares[y][x].lastKillTurn = piece.lastKillTurn;
                    }
                    newBoard.squares[y][x].immobileTurns = piece.immobileTurns || 0;
                    if (piece.stationaryTurns !== undefined) {
                        newBoard.squares[y][x].stationaryTurns = piece.stationaryTurns;
                    }
                }
            }
        }
        return newBoard;
    }
}
    class Game {
    constructor() {
        console.log('Game constructor called');
        this.board = new Board();
        this.currentTurn = COLORS.WHITE;
        this.selectedSquare = null;
        this.possibleMoves = [];
        this.moveHistory = [];
        this.gameOver = false;
        this.currentOpening = null;
        this.pendingPromotion = null; // Store pending promotion info
        this.settings = {
            customImages: true,     // Changed to true
            autoFlip: true,         // Changed to true
            annihilationMode: true, // Changed to true
            debugMode: false
        };
        this.rage = { white: 0, black: 0 };
			this.slotSpins = { white: 3, black: 3 };
        this.sellModeActive = false;
        this.isProcessingMove = false; // ADD THIS LINE to lock the board during animations

        // Initialize audio objects for sound effects
        this.audio = {
            defaultMove: new Audio('sounds/default-move.mp3'),
            defaultCapture: new Audio('sounds/default-capture.mp3'),
            dice: new Audio('sounds/dice.mp3'),
            dice67: new Audio('sounds/67roll.mp3'),
            biteOf87: new Audio('sounds/87roll.mp3'),
            freddyKill: new Audio('sounds/freddykill.mp3'),
            megaKnightPlace: new Audio('sounds/mega-knightplace.mp3'),
            megaKnight1: new Audio('sounds/mega-knight1.mp3'),
            megaKnight2: new Audio('sounds/mega-knight2.mp3'),
            mexicanMove1: new Audio('sounds/mexicanmove1.mp3'),
            mexicanMove2: new Audio('sounds/mexicanmove2.mp3'),
            mexicanMove3: new Audio('sounds/mexicanmove3.mp3'),
            mexicanMove4: new Audio('sounds/mexicanmove4.mp3'),
            mexicanCapture1: new Audio('sounds/mexicancapture1.mp3'),
            mexicanCapture2: new Audio('sounds/mexicancapture2.mp3'),
            mexicanCapture3: new Audio('sounds/mexicancapture3.mp3'),
            mexicanCapture4: new Audio('sounds/mexicancapture4.mp3'),
            gunshot: new Audio('sounds/gunshot.mp3'),
            explosion: new Audio('sounds/explosion.mp3'),
            homeless1: new Audio('sounds/homeless1.mp3'),
            homeless2: new Audio('sounds/homeless2.mp3'),
            homeless3: new Audio('sounds/homeless3.mp3'),
            homeless4: new Audio('sounds/homeless4.mp3'),
            homeless5: new Audio('sounds/homeless5.mp3'),
            lebronJames: new Audio('sounds/lebron-james.mp3'),
            laCucarachaSpawn: new Audio('sounds/la-cucarachaspawn.mp3'),
            kill: new Audio('sounds/kill.mp3'),
            chomp: new Audio('sounds/chomp.mp3'),
            birth: new Audio('sounds/birth.mp3'),
            teleport: new Audio('sounds/teleport.mp3'),
            ragebait1: new Audio('sounds/ragebait1.mp3'),
            ragebait2: new Audio('sounds/ragebait2.mp3'),
            gamble: new Audio('sounds/gamble.mp3'),      // <-- ADD THIS
            purchase: new Audio('sounds/purchase.mp3'),  // <-- ADD THIS
            failure: new Audio('sounds/failure.mp3'),    // <-- ADD this
			spin: new Audio('sounds/spin.mp3'),
            suspense1: new Audio('sounds/suspense1.mp3'), // <-- ADD THESE
            suspense2: new Audio('sounds/suspense2.mp3'),
            suspense3: new Audio('sounds/suspense3.mp3'),
            suspense4: new Audio('sounds/suspense4.mp3'),
            uwu1: new Audio('sounds/uwu1.mp3'),
            uwu2: new Audio('sounds/uwu2.mp3'),
            uwu3: new Audio('sounds/uwu3.mp3'),
            uwu4: new Audio('sounds/uwu4.mp3'),
            saul1: new Audio('sounds/saul1.mp3'),
            saul2: new Audio('sounds/saul2.mp3'),
            saul3: new Audio('sounds/saul3.mp3'),
            saul4: new Audio('sounds/saul4.mp3'),
            card: new Audio('sounds/card.mp3'),
            roulette: new Audio('sounds/roulette.mp3'),
            horse: new Audio('sounds/horse.mp3'),
            fbi: new Audio('sounds/fbi.mp3'),
            impostor: new Audio('sounds/impostor.mp3'),
            murder: new Audio('sounds/murder.mp3'),
            vent: new Audio('sounds/vent.mp3'), 
            kirk: new Audio('sounds/kirk.mp3'),
        };
        // Inside constructor()
this.isProcessingRoll = false;


        // Mega Knight system state
        this.pieceBar = { white: 4, black: 4 }; // Start with 4 pieces each
        this.hasMegaKnight = { white: false, black: false };
        this.diceRolledThisTurn = false; // Track if player already rolled this turn
        this.currentBabyTargets = null; // Store random targets for the turn

        // New sequence-based dice roll system
        this.diceRollHistory = []; // Track last 2 dice rolls for sequence matching
        this.riggedReroll = null; // Store rigged reroll values
        this.SEQUENCE_ABILITIES = {
            // Format: "firstTotal,secondTotal": "abilityName"
            "7,11": "homelessMan",
            "9,11": "queenSacrifice",
            "5,6": "superEnPassant",
            "5,8": "bishopEnhancement",
            "5,5": "mexicanPlacement",
            "6,7": "megaKnight",
            "8,7": "freddyFazbear",
            "8,8": "musketeer",
            "7,7": "killEnemy", // Can chain infinitely
            "11,11": "laCucaracha",
            "11,3": "laCucaracha",
            "3,11": "laCucaracha",
            "3,3": "laCucaracha",
            "9,9": "nuke",
            "7,6": "lebronJames",
            "9,5": "jobApplication",
            "6,9": "theBaby",
            "6,8": "rageBonus",
            "8,6": "rageBonus",
            "6,6": "placeWall",
            "5,7": "irsAgent",
            "9,6": "waifu",
            "5,9": "saulGoodman",
            "9,7": "fbiRaid",
            "9,8": "impostor",
            "9,10": "kirkified",
        };

        // La Cucaracha and Nuke state
        this.laCucarachaPlaced = false; // Prevent multiple La Cucarachas per event
        this.nukeCount = { white: 0, black: 0 }; // Track number of nukes per player
        this.nukePlacementActive = false; // Prevent multiple nuke placements at once
// ... inside constructor ...
        
        // LeBron James state
        this.lebronCount = { white: 0, black: 0 };
        this.lebronPlacementActive = false;
        // Debug mode state
        this.debugPlacementActive = false;
        this.debugDeleteActive = false;
        this.selectedDebugPiece = null;
        this.debugPlacementDialogOpen = false;
        this.debugDeleteDialogOpen = false;
        this.opponentDebugMode = false;

        // Special abilities state
        this.specialAbilities = {
            superEnPassantWhite: false, // White pawns can kill any adjacent enemy diagonally forward
            superEnPassantBlack: false, // Black pawns can kill any adjacent enemy diagonally forward
            bishopEnhancedWhite: false, // White bishops can move 1 tile horizontally/vertically
            bishopEnhancedBlack: false, // Black bishops can move 1 tile horizontally/vertically
            homelessMen: [], // Array of homeless men: {position: {x,y}, color: color}
            pawnPlacedThisTurn: false // Track if pawn was already placed this turn
        };
        this.openingPositions = new Map();
        this.precalculateOpenings();
        this.loadSettings();
        this.initializeUI();
        this.setupDebugEventListeners();
        this.showScreen('main-menu');
        this.network = new NetworkManager(this);
    }

        initializeUI() {
        // Menu event listeners
        const playGameBtn = document.getElementById('play-game');
        const importMenuBtn = document.getElementById('import-menu-btn');
        const settingsBtn = document.getElementById('settings');
        
        if (importMenuBtn) {
            importMenuBtn.addEventListener('click', () => {
                this.showImportDialog();
            });
        }
        const saveSettingsBtn = document.getElementById('save-settings');
        const backToMenuBtn = document.getElementById('back-to-menu');
        const backToMenuFromGameBtn = document.getElementById('back-to-menu-from-game');
        
        document.getElementById('sell-button')?.addEventListener('click', () => this.toggleSellMode());
        document.getElementById('shop-button')?.addEventListener('click', () => this.openShop());
        document.getElementById('arcade-button')?.addEventListener('click', () => this.openArcade());
        document.getElementById('slot-spin-btn')?.addEventListener('click', () => this.playSlotMachine());
        document.getElementById('host-btn')?.addEventListener('click', () => this.network.hostGame());
document.getElementById('join-btn')?.addEventListener('click', () => {
    const hostId = document.getElementById('join-id').value;
    if (hostId) this.network.joinGame(hostId);
});
        // Setup Export Button
        const exportBtn = document.getElementById('export-button');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => this.exportState());
        }

        if (playGameBtn) {
            playGameBtn.addEventListener('click', () => {
                console.log('Play Game button clicked');
                this.startGame();
            });
        }
        
        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => {
                console.log('Settings button clicked');
                this.showSettings();
            });
        }
        if (saveSettingsBtn) {
            saveSettingsBtn.addEventListener('click', () => {
                console.log('Save Settings button clicked');
                this.saveSettings();
            });
        }
        const gamblingWarningBtn = document.getElementById('gambling-warning-btn');
        if (gamblingWarningBtn) {
            gamblingWarningBtn.addEventListener('click', () => {
                alert("⚠️ GAMBLECHESS WARNING ⚠️\n\nGambleChess is a fun, simulated hobby game. However, in real life, gambling carries serious financial and emotional risks. Please gamble responsibly and treat real life with caution!");
            });
        }

        // --- NEW: Mobile Mode Toggle ---
        const mobileToggle = document.getElementById('mobile-mode-toggle');
        if (mobileToggle) {
            mobileToggle.addEventListener('change', (e) => {
                if (e.target.checked) {
                    document.body.classList.add('mobile-mode');
                } else {
                    document.body.classList.remove('mobile-mode');
                }
            });
        }
        if (backToMenuBtn) {
            backToMenuBtn.addEventListener('click', () => {
                console.log('Back to Menu button clicked');
                this.showScreen('main-menu');
            });
        }
        if (backToMenuFromGameBtn) {
            backToMenuFromGameBtn.addEventListener('click', () => {
                console.log('Back to Menu from Game button clicked');
                this.showScreen('main-menu');
            });
        }

        const boardElement = document.querySelector('.board');
        if (boardElement) {
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const square = document.createElement('div');
                    square.className = `square ${(x + y) % 2 === 0 ? 'light' : 'dark'}`;
                    square.dataset.x = x;
                    square.dataset.y = y;
                    square.addEventListener('click', () => this.handleSquareClick({x, y}));
                    boardElement.appendChild(square);
                }
            }
        }

        const flipBoardBtn = document.getElementById('flip-board');
        const attemptTakebackBtn = document.getElementById('attempt-takeback');
        const placeBtn = document.getElementById('place-button');

        if (flipBoardBtn) flipBoardBtn.addEventListener('click', () => this.flipBoard());
        if (attemptTakebackBtn) attemptTakebackBtn.addEventListener('click', () => this.attemptTakeback());
        if (placeBtn) placeBtn.addEventListener('click', () => this.handlePlaceButton());
        // Initialize debug button visibility
        this.updateDebugButton();

        // Initialize piece bar
        this.initializePieceBar();

        // In-game dice rolling buttons - add null checks
        const mainMenuRollBtn = document.getElementById('main-menu-roll-d6');
        const roll2d6Btn = document.getElementById('roll-2d6');

        if (mainMenuRollBtn) mainMenuRollBtn.addEventListener('click', () => this.rollTwoD6());
        if (roll2d6Btn) roll2d6Btn.addEventListener('click', () => this.rollTwoD6());
    }

    // Setup debug event listeners using board delegation
    // Setup debug event listeners using board delegation
    setupDebugEventListeners() {
        const boardElement = document.querySelector('.board');
        if (boardElement) {
            boardElement.addEventListener('click', (e) => {
                // FIX: Use closest('.square') to handle clicks on the piece image/div
                const square = e.target.closest('.square');
                
                if (square) {
                    const x = parseInt(square.dataset.x);
                    const y = parseInt(square.dataset.y);

                    // Handle debug placement
if (this.debugPlacementActive && !this.board.getPiece({x, y})) {
    if (this.network && this.network.connection) {
        let isMyTurn = (this.currentTurn === 'white' && this.network.isHost) || (this.currentTurn === 'black' && !this.network.isHost);
        if (!isMyTurn) return;
    }

    const placementDialog = document.querySelector('.debug-placement-dialog');
    if (placementDialog && this.selectedDebugPiece) {
        let pieceClass;
        switch (this.selectedDebugPiece.type) {
            case PIECE_TYPES.PAWN: pieceClass = Pawn; break;
            case PIECE_TYPES.KNIGHT: pieceClass = Knight; break;
            case PIECE_TYPES.BISHOP: pieceClass = Bishop; break;
            case PIECE_TYPES.ROOK: pieceClass = Rook; break;
            case PIECE_TYPES.QUEEN: pieceClass = Queen; break;
            case PIECE_TYPES.KING: pieceClass = King; break;
            case PIECE_TYPES.MEGA_KNIGHT: pieceClass = MegaKnight; break;
            case PIECE_TYPES.MUSKETEER: pieceClass = Musketeer; break;
            case PIECE_TYPES.HOMELESS_MAN: pieceClass = HomelessMan; break;
            case PIECE_TYPES.MEXICAN: pieceClass = Mexican; break;
            case PIECE_TYPES.LA_CUCARACHA: pieceClass = LaCucaracha; break;
            case PIECE_TYPES.FREDDY_FAZBEAR: pieceClass = FreddyFazbear; break;
            case PIECE_TYPES.ROYAL_GHOST: pieceClass = RoyalGhost; break;
            case PIECE_TYPES.BABY: pieceClass = Baby; break;
            case PIECE_TYPES.WALL: pieceClass = Wall; break;
            case PIECE_TYPES.IRS_AGENT: pieceClass = IRSAgent; break;
            case PIECE_TYPES.WAIFU: pieceClass = Waifu; break;
            case PIECE_TYPES.SAUL_GOODMAN: pieceClass = SaulGoodman; break;
        }
        
        this.board.setPiece({x, y}, new pieceClass(this.selectedDebugPiece.color));

        if (this.selectedDebugPiece.type === PIECE_TYPES.HOMELESS_MAN) {
            this.specialAbilities.homelessMen.push({position: {x, y}, color: this.selectedDebugPiece.color});
        }

        this.debugPlacementActive = false;
        this.selectedDebugPiece = null;
        placementDialog.remove();
        this.cleanupDebugEventListeners();
        this.updateUI();
        if (this.network && this.network.isHost) this.network.broadcastState();
    }
}

                    // Handle debug deletion
if (this.debugDeleteActive) {
    if (this.network && this.network.connection) {
        let isMyTurn = (this.currentTurn === 'white' && this.network.isHost) || (this.currentTurn === 'black' && !this.network.isHost);
        if (!isMyTurn) return;
    }

    const deleteDialog = document.querySelector('.debug-delete-dialog');
    if (deleteDialog) {
        const piece = this.board.getPiece({x, y});
        if (piece) {
            this.board.setPiece({x, y}, null);
            this.debugDeleteActive = false;
            deleteDialog.remove();
            this.cleanupDebugEventListeners();
            this.updateUI();
            if (this.network && this.network.isHost) this.network.broadcastState();
        }
    }
}
                }
            });
        }
    }

    async handleSquareClick(position, isGuestClick = false) {
        // Prevent clicks if the game is over, animating, spinning slots, or processing roll
        if (this.gameOver || this.isProcessingMove || this.isSpinning || this.isProcessingRoll) return;

if (this.sellModeActive) {
            this.handleSellClick(position);
            return;
        }

        // --- ONLINE MULTIPLAYER ROUTING ---
        if (this.network && this.network.connection) {
            if (this.currentTurn === 'black' && this.network.isHost && !isGuestClick) return;
            if (this.currentTurn === 'white' && !this.network.isHost) return;

            if (!this.network.isHost && !isGuestClick) {
                const piece = this.board.getPiece(position);
                
                // If we already selected a piece and clicked a valid move...
if (this.selectedSquare && this.possibleMoves.some(move => move.x === position.x && move.y === position.y)) {
    // Guest no longer plays audio locally here to prevent echo/wrong sounds.
    // Instead, the Host processes the move and sends back the exact 'PLAY_SOUND' command.
    this.network.sendAction('EXECUTE_MOVE', { from: this.selectedSquare, to: position });
    this.deselectSquare();
    return; 
}
            }
        }
        // ----------------------------------

    // ... (leave the rest of the handleSquareClick function exactly as it is)
        // 2. Handle Sell Mode intercept
        

        // 3. Don't handle normal clicks when debug dialogs are open
        if (document.querySelector('.debug-placement-dialog') || document.querySelector('.debug-delete-dialog')) {
            return;
        }

        const piece = this.board.getPiece(position);

        if (this.selectedSquare) {
            if (this.possibleMoves.some(move => move.x === position.x && move.y === position.y)) {
                
                // LOCK THE BOARD
                this.isProcessingMove = true; 
                try {
                    await this.makeMove(this.selectedSquare, position);
                } finally {
                    // UNLOCK THE BOARD NO MATTER WHAT HAPPENS
                    this.isProcessingMove = false; 
                }
                
            } else if (piece && piece.color === this.currentTurn) {
                await this.selectSquare(position);
            } else {
                this.deselectSquare();
            }
        } else if (piece && piece.color === this.currentTurn) {
            await this.selectSquare(position);
        }
    }

    async selectSquare(position) {
        // --- FIX: Define the piece variable first! ---
        const piece = this.board.getPiece(position);

        // If selecting a Baby and targets haven't been generated for this turn yet, generate them
        if (piece && piece.type === PIECE_TYPES.BABY && !this.currentBabyTargets) {
            this.generateBabyTargets();
        }
        
        this.selectedSquare = position;
        this.possibleMoves = this.getPossibleMoves(position);
        await this.updateUI();
    }

    deselectSquare() {
        this.selectedSquare = null;
        this.possibleMoves = [];
        this.updateUI();
    }// Add this helper method to Game class
    generateBabyTargets() {
        const targets = [];
        let attempts = 0;
        
        // Generate 8 unique random positions
        while (targets.length < 8 && attempts < 100) {
            const x = Math.floor(Math.random() * 8);
            const y = Math.floor(Math.random() * 8);
            
            // We only check if we already picked this square. 
            // We DO NOT check for friendly pieces anymore, allowing the baby to target them.
            const alreadyAdded = targets.some(t => t.x === x && t.y === y);

            if (!alreadyAdded) {
                targets.push({x, y});
            }
            attempts++;
        }
        this.currentBabyTargets = targets;
        console.log("Baby targets generated (Friendly Fire Enabled):", this.currentBabyTargets);
    }

    getPossibleMoves(position) {
        const piece = this.board.getPiece(position);
        
        if (!piece) return [];

        const moves = [];
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const to = {x, y};
                if (this.isValidMove(position, to)) {
                    moves.push(to);
                }
            }
        }
        return moves;
    }

    isValidMove(from, to) {
        const piece = this.board.getPiece(from);
        if (!piece) return false;

        // 1. Check for immobile status (Job Application ability)
        if (piece.immobileTurns > 0) return false;

        const targetPiece = this.board.getPiece(to);

        if (targetPiece && targetPiece.type === PIECE_TYPES.WALL) {
            // Normal pieces cannot move onto/capture the wall
            return false;
        }
                // NEW: WAIFU TRAP CHECK - Cannot move if adjacent to an ENEMY Waifu
        if (this.isWaifuTrapped(from, piece.color)) {
            return false; // Trapped by Waifu!
        }


        // NEW: SAUL GOODMAN LIABILITY ZONE
        const specialPieces = [PIECE_TYPES.MEGA_KNIGHT, PIECE_TYPES.BABY, PIECE_TYPES.MEXICAN, PIECE_TYPES.FREDDY_FAZBEAR, PIECE_TYPES.LA_CUCARACHA, PIECE_TYPES.WAIFU, PIECE_TYPES.IRS_AGENT, PIECE_TYPES.IMPOSTOR, PIECE_TYPES.MUSKETEER, PIECE_TYPES.ROYAL_GHOST];
        if (specialPieces.includes(piece.type)) {
            const enemyColor = piece.color === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
            if (this.isLiabilityZone(to, enemyColor)) return false; // Block moving into enemy zone
        }
        if (targetPiece && targetPiece.type === PIECE_TYPES.ROYAL_GHOST && !targetPiece.vulnerable) {
            // Cannot attack invulnerable ghost
            return false; 
        }
        // 2. Cannot capture own pieces (EXCEPTION: Baby can kill friendly troops)
        if (targetPiece && targetPiece.color === piece.color) {
             // If it's NOT a baby, block the move. If it IS a baby, allow it.
             if (piece.type !== PIECE_TYPES.BABY) {
                 return false;
             }
        }

        // 3. Check geometry and specific piece rules
        // We pass 'this' (the game instance) so pieces like Baby or Enhanced Bishop can check game state
        const lastMove = this.moveHistory.length > 0 ? this.moveHistory[this.moveHistory.length - 1] : null;
        if (!piece.canMove(from, to, this.board, lastMove, this)) {
            return false;
        }

        // 4. Check path clearance for sliding pieces
        // (Knights, Mexican, etc. jump, but Rooks/Queens/Bishops cannot)
        if ([PIECE_TYPES.QUEEN, PIECE_TYPES.ROOK, PIECE_TYPES.BISHOP, PIECE_TYPES.MUSKETEER, PIECE_TYPES.WAIFU, PIECE_TYPES.IRS_AGENT].includes(piece.type)) {
            if (!this.board.isPathClear(from, to)) return false;
        }

        // 5. Standard Chess Rule: Cannot move into Check
        // (This rule is ignored if Annihilation Mode is on)
        if (!this.settings.annihilationMode) {
            const tempBoard = this.board.clone();
            this.simulateMove(tempBoard, from, to);
            if (this.isInCheck(piece.color, tempBoard)) {
                return false;
            }
        }

        return true;
    }
    async makeMove(from, to) {
        // --- NEW: FULL STATE SNAPSHOT FOR TAKEBACKS ---
        const preMoveSnapshot = {
            board: this.board.clone(),
            rage: { ...this.rage },
            pieceBar: { ...this.pieceBar }
        };

        const piece = this.board.getPiece(from);
        const capturedPiece = this.board.getPiece(to);
        let enPassantCapture = null;
        let castlingRookMove = null;
        if (capturedPiece && capturedPiece.type === PIECE_TYPES.MEGA_KNIGHT) {
            this.hasMegaKnight[capturedPiece.color] = false;
        }
        
        // Play movement/capture sound and SYNC IT
        let soundToPlay = null;

        if (piece.type === PIECE_TYPES.WAIFU) {
            soundToPlay = `uwu${Math.floor(Math.random() * 4) + 1}`;
        } else if (piece.type === PIECE_TYPES.SAUL_GOODMAN) {
            soundToPlay = `saul${Math.floor(Math.random() * 4) + 1}`;
            piece.stationaryTurns = -1; // Reset to -1 so it becomes 0 at the end of processTurnSwitch
        } else if (piece.type === PIECE_TYPES.BABY) {
            soundToPlay = 'teleport';
        } else if (capturedPiece) {
            if (piece.type === PIECE_TYPES.MEGA_KNIGHT) soundToPlay = `megaKnight${Math.floor(Math.random() * 2) + 1}`;
            else if (piece.type === PIECE_TYPES.MEXICAN) soundToPlay = `mexicanCapture${Math.floor(Math.random() * 4) + 1}`;
            else soundToPlay = 'defaultCapture';
        } else {
            if (piece.type === PIECE_TYPES.MEGA_KNIGHT) soundToPlay = `megaKnight${Math.floor(Math.random() * 2) + 1}`;
            else if (piece.type === PIECE_TYPES.MEXICAN) soundToPlay = `mexicanMove${Math.floor(Math.random() * 4) + 1}`;
            else if (piece.type === PIECE_TYPES.IMPOSTOR) soundToPlay = 'vent';
            else soundToPlay = 'defaultMove';
        }

        if (soundToPlay) {
            this.audio[soundToPlay].currentTime = 0;
            this.audio[soundToPlay].play().catch(e => console.log('Audio error:', e));
            
            // --- FIX: Sync the exact sound over the network if we are the Host ---
            if (this.network && this.network.connection && this.network.isHost) {
                this.network.sendHostAction('PLAY_SOUND', soundToPlay);
            }
        }

        // Handle en passant capture
        if (piece.type === PIECE_TYPES.PAWN && Math.abs(to.x - from.x) === 1 && !capturedPiece) {
            enPassantCapture = {x: to.x, y: from.y};
            this.board.setPiece(enPassantCapture, null);
        }

        // Handle castling
        if (piece.type === PIECE_TYPES.KING && Math.abs(to.x - from.x) === 2) {
            if (to.x === 6) { // Kingside
                castlingRookMove = {from: {x: 7, y: from.y}, to: {x: 5, y: from.y}};
                this.board.movePiece(castlingRookMove.from, castlingRookMove.to);
            } else if (to.x === 2) { // Queenside
                castlingRookMove = {from: {x: 0, y: from.y}, to: {x: 3, y: from.y}};
                this.board.movePiece(castlingRookMove.from, castlingRookMove.to);
            }
        }

        // Only move the piece ONCE
        this.board.movePiece(from, to);

        if (capturedPiece && capturedPiece.type === PIECE_TYPES.IMPOSTOR) {
            this.setGameStatus(`IMPOSTOR EJECTED! It took the attacker down with it!`);
            this.board.setPiece(to, null); 
            this.createBloodEffect(to);
            this.audio.explosion.currentTime = 0;
            this.audio.explosion.play().catch(e => console.log(e)); 
            if (this.network && this.network.isHost) this.network.sendHostAction('PLAY_SOUND', 'explosion');
        }

        // IRS Agent Capture Steal
        if (piece.type === PIECE_TYPES.IRS_AGENT && capturedPiece) {
            const enemyColor = piece.color === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
            
            // Steals 33% of enemy's current Rage (rounded up), strictly capped at 4
            const amountToSteal = Math.min(4, Math.ceil(this.rage[enemyColor] * 0.33));
            
            if (amountToSteal > 0) {
                this.rage[enemyColor] -= amountToSteal;
                this.rage[piece.color] += amountToSteal;
                this.updateRageDisplay();
                this.setGameStatus(`IRS Agent audited ${amountToSteal} Rage during capture!`);
            } else {
                this.setGameStatus(`IRS Agent captured a piece, but the enemy is broke!`);
            }
        }
       // Handle King Promotion Logic
        if (piece.type === PIECE_TYPES.KING) {
            if ((piece.color === COLORS.WHITE && to.y === 0) || 
                (piece.color === COLORS.BLACK && to.y === 7)) {
                
                const ghost = new RoyalGhost(piece.color);
                ghost.vulnerable = false; // Starts invulnerable
                this.board.setPiece(to, ghost);
                
                // Wait for popup before continuing
                await this.showKingTransformationPopup(); 
            }
        }

        // Royal Ghost Logic: If it kills, mark the turn number
        if (piece.type === PIECE_TYPES.ROYAL_GHOST && capturedPiece) {
            // We use moveHistory.length as a proxy for the current turn number
            piece.lastKillTurn = this.moveHistory.length; 
        }

        if (piece.type === PIECE_TYPES.IMPOSTOR && capturedPiece) {
        this.audio.murder.play().catch(e => console.log('Audio error:', e));
        }

        // Passive Abilities
        this.handleHomelessManKill();
        await this.handleAllFreddyPassiveKills(); 
        this.handleLaCucarachaAbility();

        // Track pieces killed by special abilities
        let megaKnightKills = [];
        let musketeerKills = [];
        let nukeKills = [];

        // Handle mega knight area kill effect
        if (piece.type === PIECE_TYPES.MEGA_KNIGHT) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue; 
                    const killPos = { x: to.x + dx, y: to.y + dy };
                    if (this.board.isValidPosition(killPos)) {
                        const targetPiece = this.board.getPiece(killPos);
                        if (targetPiece) {
                            // Invulnerable Royal Ghost survives Mega Knight
                            if (targetPiece.type === PIECE_TYPES.ROYAL_GHOST && !targetPiece.vulnerable) {
                                continue; 
                            }
                            if (targetPiece.type === PIECE_TYPES.WALL) continue;
                            if (this.isLiabilityZone(killPos, targetPiece.color)) continue;
                            if (targetPiece.type === PIECE_TYPES.MEGA_KNIGHT) {
                                this.hasMegaKnight[targetPiece.color] = false;
                            }

                            megaKnightKills.push({ position: killPos, piece: targetPiece });
                            this.board.setPiece(killPos, null);
                        }
                    }
                }
            }
        }

        // Handle musketeer column kill effect
        if (piece.type === PIECE_TYPES.MUSKETEER) {
            this.handleMusketeerKill(to);
        }
        
        // Check for pawn promotion
        if (piece.type === PIECE_TYPES.PAWN && (to.y === 0 || to.y === 7)) {
            const promotionChoice = await this.showPromotionDialog(piece.color);
            this.board.setPiece(to, promotionChoice);
        }

        const move = {
            from,
            to,
            piece,
            capturedPiece,
            enPassantCapture,
            castlingRookMove,
            promotedTo: piece.type === PIECE_TYPES.PAWN && (to.y === 0 || to.y === 7) ? this.board.getPiece(to).type : null,
            megaKnightKills,
            musketeerKills,
            nukeKills,
            snapshot: preMoveSnapshot // Save the snapshot
        };
        this.moveHistory.push(move);
        
        // Use central function to switch turn, handle timers, and update UI
        this.processTurnSwitch();
    
    }
// Centralized function to handle turn switching and cleanup
    // Centralized function to handle turn switching and cleanup
    processTurnSwitch() {
        // 1. Decrement immobile turns for the player whose turn is ENDING (this.currentTurn)
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = this.board.getPiece({x, y});
                if (p && p.color === this.currentTurn && p.immobileTurns > 0) {
                    p.immobileTurns--;
                }
            }
        }
        // 1.5 Increment Saul Goodman stationary turns
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = this.board.getPiece({x, y});
                if (p && p.color === this.currentTurn && p.type === PIECE_TYPES.SAUL_GOODMAN) {
                    p.stationaryTurns++;
                }
            }
        }

        // 2. Flip Turn
                // 2. Flip Turn
        this.currentTurn = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
        
        // --- NEW: Reset slot spins for the new player ---
        this.slotSpins[this.currentTurn] = 3;
        this.updateSlotUI();


        // 3. Reset Flags
        this.diceRolledThisTurn = false;
        this.specialAbilities.pawnPlacedThisTurn = false;
        if (this.kirkTurnsLeft > 0) this.kirkTurnsLeft--;
        this.laCucarachaPlaced = false;
        this.currentBabyTargets = null; // Reset baby targets

        // 4. Update Game State
        this.checkOpening();
        this.checkGameStatus();
        // --- NEW: Update Royal Ghost Vulnerability ---
        // A ghost is INVULNERABLE if it killed something last turn.
        // So, if (currentTurn - lastKillTurn) <= 1, it is safe.
        // Note: moveHistory.length increases by 1 every move.
        // If I killed on turn 10, moveHistory is 11 now. 11-10 = 1 (Invulnerable).
        // On turn 12, 12-10 = 2 (Vulnerable again).
        
        // --- FIX: Update Royal Ghost Vulnerability ---
        // Logic: Ghost is naturally INVULNERABLE (False).
        // It becomes VULNERABLE (True) only if it killed something recently.
        
        const currentTurnIndex = this.moveHistory.length;
        
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = this.board.getPiece({x, y});
                if (p && p.type === PIECE_TYPES.ROYAL_GHOST) {
                    // Check if the ghost killed something within the last 2 moves (1 full round)
                    if (p.lastKillTurn >= 0 && (currentTurnIndex - p.lastKillTurn) <= 2) {
                        p.vulnerable = true; // Revealed! (Can be killed)
                    } else {
                        p.vulnerable = false; // Hidden! (Cannot be killed)
                    }
                }
            }
        // ---------------------------------------------
        }
        // --- FIX: Call deselectSquare() to clear highlights AND update UI ---
        this.deselectSquare();

        // 5. Auto Flip
        if (this.settings.autoFlip) {
            this.flipBoard();
        }

        // --- BROADCAST TO GUEST ---
        if (this.network && this.network.isHost) {
            this.network.broadcastState();
        }
    } // <-- This is the final closing bracket for processTurnSwitch()}

    isInCheck(color, board = this.board) {
        // Find the King
        let kingPos = null;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = board.getPiece({x, y});
                if (p && p.type === PIECE_TYPES.KING && p.color === color) {
                    kingPos = {x, y };
                    break;
                }
            }
            if (kingPos) break;
        }

        if (!kingPos) return false;

        // Check enemies
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = board.getPiece({x, y});
                if (piece && piece.color !== color) {
                    // Pass null for 'game' to prevent infinite loops with Baby
                    if (piece.canMove({x, y}, kingPos, board, null, null)) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    canPieceAttack(from, to, board) {
        const piece = board.getPiece(from);
        if (!piece) return false;

        if (!piece.canMove(from, to, board)) return false;

        if ([PIECE_TYPES.QUEEN, PIECE_TYPES.ROOK, PIECE_TYPES.BISHOP].includes(piece.type)) {
            if (!board.isPathClear(from, to)) return false;
        }

        return true;
    }

    simulateMove(board, from, to) {
        const piece = board.getPiece(from);
        const lastMove = this.moveHistory.length > 0 ? this.moveHistory[this.moveHistory.length - 1] : null;

        // Handle en passant capture
        if (piece.type === PIECE_TYPES.PAWN && Math.abs(to.x - from.x) === 1 && !board.getPiece(to)) {
            // En passant: remove the captured pawn
            const capturedPawnPos = {x: to.x, y: from.y};
            board.setPiece(capturedPawnPos, null);
        }

        board.movePiece(from, to);

        // Handle castling
        if (piece.type === PIECE_TYPES.KING && Math.abs(to.x - from.x) === 2) {
            if (to.x === 6) { // Kingside
                board.movePiece({x: 7, y: from.y}, {x: 5, y: from.y});
            } else if (to.x === 2) { // Queenside
                board.movePiece({x: 0, y: from.y}, {x: 3, y: from.y});
            }
        }

        // Pawn promotion
        if (piece.type === PIECE_TYPES.PAWN && (to.y === 0 || to.y === 7)) {
            board.setPiece(to, new Queen(piece.color));
        }

        // --- FIX: King Promotion to Royal Ghost in Simulation ---
        if (piece.type === PIECE_TYPES.KING && (to.y === 0 || to.y === 7)) {
            const ghost = new RoyalGhost(piece.color);
            ghost.vulnerable = false; // Starts invulnerable
            board.setPiece(to, ghost);
        }
    }
    findKing(color, board = this.board) {
        // Priority 1: Find the actual King
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = board.getPiece({x, y});
                if (piece && piece.type === PIECE_TYPES.KING && piece.color === color) {
                    return {x, y};
                }
            }
        }
        
        // Priority 2: Find the Royal Ghost (if King is gone/transformed)
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = board.getPiece({x, y});
                if (piece && piece.type === PIECE_TYPES.ROYAL_GHOST && piece.color === color) {
                    return {x, y};
                }
            }
        }
        
        return null;
    }
countPieces(color) {
        let count = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                // Count pieces, but completely ignore WALLS
                if (piece && piece.color === color && piece.type !== PIECE_TYPES.WALL) {
                    count++;
                }
            }
        }
        return count;
    }

    checkGameStatus() {
        if (this.settings.annihilationMode) {
            // Annihilation mode: win by capturing all opponent pieces
            const whitePieces = this.countPieces(COLORS.WHITE);
            const blackPieces = this.countPieces(COLORS.BLACK);

            if (whitePieces === 0) {
                this.gameOver = true;
                this.setGameStatus('Black wins by annihilation!');
            } else if (blackPieces === 0) {
                this.gameOver = true;
                this.setGameStatus('White wins by annihilation!');
            } else {
                this.setGameStatus(`White: ${whitePieces} pieces | Black: ${blackPieces} pieces`);
            }
        } else {
            // Normal chess: check/checkmate rules
            if (this.isCheckmate()) {
                this.gameOver = true;
                const winner = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
                this.setGameStatus(`${winner.charAt(0).toUpperCase() + winner.slice(1)} wins by checkmate!`);
            } else if (this.isStalemate()) {
                this.gameOver = true;
                this.setGameStatus('Stalemate! The game is a draw.');
            } else if (this.isInCheck(this.currentTurn)) {
                this.setGameStatus(`${this.currentTurn.charAt(0).toUpperCase() + this.currentTurn.slice(1)} is in check!`);
            } else {
                this.setGameStatus('');
            }
        }
    }

    isCheckmate() {
        if (!this.isInCheck(this.currentTurn)) return false;

        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.color === this.currentTurn) {
                    const moves = this.getPossibleMoves({x, y});
                    if (moves.length > 0) return false;
                }
            }
        }
        return true;
    }

    isStalemate() {
        if (this.isInCheck(this.currentTurn)) return false;

        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.color === this.currentTurn) {
                    const moves = this.getPossibleMoves({x, y});
                    if (moves.length > 0) return false;
                }
            }
        }
        return true;
    }

    setGameStatus(message) {
        document.querySelector('.game-status').textContent = message;
    }

    async updateUI() {
        const squares = document.querySelectorAll('.square');
        const useImages = true; // Force images ON

        for (const square of squares) {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);
            const piece = this.board.getPiece({x, y});

            // 1. Reset Square
            square.className = 'square'; 
            if ((x + y) % 2 === 0) square.classList.add('light');
            else square.classList.add('dark');
            
            // Clear content & styles
            square.textContent = ''; 
            square.style.opacity = ''; // RESET square opacity (Fixes the white tile issue)
            square.style.filter = '';
            square.style.backgroundImage = ''; 

                        // Remove hats
            const existingHat = square.querySelector('.job-hat');
            if (existingHat) existingHat.remove();

            // --- SAUL GOODMAN LIABILITY ZONE VISUALS ---
            // Placed outside if(piece) so it highlights empty squares too!
            if (this.isLiabilityZone({x, y}, COLORS.WHITE) || this.isLiabilityZone({x, y}, COLORS.BLACK)) {
                square.classList.add('liability-zone');
            }

            // 2. Render Piece
            if (piece) {

                if (useImages) {
                    // --- IMAGE MODE ---
                    const typeSlug = piece.type.replace(/_/g, '-'); 
                    
                    // Create a dedicated element for the piece image
                    // This allows us to fade the piece WITHOUT fading the square background
                    const pieceDiv = document.createElement('div');
                    pieceDiv.classList.add(`${piece.color}-${typeSlug}`);
                    pieceDiv.style.width = '100%';
                    pieceDiv.style.height = '100%';
                    pieceDiv.style.backgroundSize = 'contain';
                    pieceDiv.style.backgroundRepeat = 'no-repeat';
                    pieceDiv.style.backgroundPosition = 'center';
                    
                    // Handle manual background image for Ghost if needed
                    if (piece.type === PIECE_TYPES.ROYAL_GHOST) {
                        // Ensure image loads
                        const imageName = `${piece.color}-royal-ghost.png`;
                        pieceDiv.style.backgroundImage = `url('images/pieces/${imageName}')`;
                        
                        // Apply Ghost Effect ONLY to the pieceDiv
                        if (!piece.vulnerable) {
                            pieceDiv.style.opacity = '0.5'; 
                            pieceDiv.style.filter = 'grayscale(100%)'; 
                        } else {
                            pieceDiv.style.opacity = '1';
                        }
                    }

                    // --- KIRKIFIED OVERRIDE ---
                    if (this.kirkTurnsLeft > 0) {
                        pieceDiv.style.backgroundImage = `url('images/misc/kirkpiece.png')`;
                    }

                    square.appendChild(pieceDiv);

                } else {
                    // --- SYMBOL MODE ---
                    const symbol = (PIECE_SYMBOLS[piece.color] && PIECE_SYMBOLS[piece.color][piece.type]) 
                                   ? PIECE_SYMBOLS[piece.color][piece.type] 
                                   : '?';
                    square.textContent = symbol;
                    square.style.color = piece.color === 'white' ? 'white' : 'black';
                    square.style.textShadow = piece.color === 'white' ? '0 0 2px black' : '0 0 2px white';
                }

                // 3. Job Application Hat
                if (piece.immobileTurns > 0) {
                    const hat = document.createElement('img');
                    hat.src = 'images/misc/mcdonaldhat.png';
                    hat.className = 'job-hat';
                    square.appendChild(hat);
                }
                                // Add right after clearing square content and styles:
                if (this.isLiabilityZone({x, y}, COLORS.WHITE) || this.isLiabilityZone({x, y}, COLORS.BLACK)) {
                    square.classList.add('liability-zone');
                }

                // --- NEW WAIFU TRAP VISUALS ---
                if (this.isWaifuTrapped({x, y}, piece.color)) {
                    square.classList.add('waifu-trap-zone');
                    
                    const heart = document.createElement('div');
                    heart.textContent = '💖';
                    heart.className = 'waifu-heart';
                    square.appendChild(heart);
                }

            
            }
            
        }

        // 4. Highlights (Removed the kirkTurnsLeft block so game remains playable)
        if (this.selectedSquare) {
            const sel = document.querySelector(`[data-x="${this.selectedSquare.x}"][data-y="${this.selectedSquare.y}"]`);
            if (sel) sel.classList.add('selected');
        }
        if (this.possibleMoves) {
            this.possibleMoves.forEach(move => {
                const moveEl = document.querySelector(`[data-x="${move.x}"][data-y="${move.y}"]`);
                if (moveEl) moveEl.classList.add('possible-move');
            });
        }

        // 5. Turn Indicator
        const turnIndicator = document.querySelector('.turn-indicator');
        if (turnIndicator) {
            turnIndicator.textContent = `${this.currentTurn.charAt(0).toUpperCase() + this.currentTurn.slice(1)}'s turn`;
        }
    }

    async newGame() {
        this.board = new Board();
        this.currentTurn = COLORS.WHITE;
        this.selectedSquare = null;
        this.possibleMoves = [];
        this.moveHistory = [];
        this.gameOver = false;

        // --- FIX: Reset Economy & Inventory ---
        this.rage = { white: 0, black: 0 };
        this.slotSpins = { white: 3, black: 3 };
        this.nukeCount = { white: 0, black: 0 };
        this.lebronCount = { white: 0, black: 0 };

        // Reset mega knight system
        this.pieceBar = { white: 4, black: 4 };
        this.hasMegaKnight = { white: false, black: false };
        this.diceRolledThisTurn = false;
        this.kirkTurnsLeft = 0;

        // Reset special abilities
        this.specialAbilities = {
            superEnPassantWhite: false,
            superEnPassantBlack: false,
            bishopEnhancedWhite: false,
            bishopEnhancedBlack: false,
            homelessMen: [], 
            pawnPlacedThisTurn: false 
        };

        // --- FIX: Update all UI elements to reflect the resets ---
        this.updatePieceBar();
        this.updateRageDisplay();
        this.updateSlotUI();
        this.setGameStatus('');
    }

    async undoMove(shouldFlipBoard = true) {
        if (this.moveHistory.length === 0) return;

        const lastMove = this.moveHistory.pop();

        // Restore full game state from snapshot
        if (lastMove.snapshot) {
            this.board = lastMove.snapshot.board.clone();
            this.rage = { ...lastMove.snapshot.rage };
            this.pieceBar = { ...lastMove.snapshot.pieceBar };
            
            this.updatePieceBar();
            this.updateRageDisplay();
        }

        this.currentTurn = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
        this.deselectSquare();

        // Auto-flip board if enabled and requested (flip back when undoing)
        if (shouldFlipBoard && this.settings.autoFlip) {
            this.flipBoard();
        }

        // Update opening recognition after undo
        this.checkOpening();
        this.checkGameStatus();
        await this.updateUI();
    }

    async attemptTakeback(syncedResult = null) {
        if (this.moveHistory.length === 0) {
            if (syncedResult === null) this.setGameStatus("No moves to take back!");
            return;
        }

        if (this.diceRolledThisTurn) {
            if (syncedResult === null) this.setGameStatus("Cannot take back after rolling dice!");
            return;
        }

        const lastMove = this.moveHistory[this.moveHistory.length - 1];

        if (this.network && this.network.connection && syncedResult === null) {
            const myColor = this.network.isHost ? COLORS.WHITE : COLORS.BLACK;
            if (lastMove.piece.color !== myColor) {
                this.setGameStatus("You can only take back your own move!");
                return;
            }
        }

        // --- FIX: CREATE THE DIALOG BOX ---
        const dialog = document.createElement('div');
        dialog.id = 'takeback-dialog';
        dialog.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            background: #f9f9f9; padding: 25px; border-radius: 12px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.3); z-index: 2500; text-align: center;
            border: 3px solid #ccc; min-width: 300px;
        `;
        
        const title = document.createElement('h3');
        title.textContent = '🎲 GAMBLE: Attempt Takeback?';
        title.style.margin = '0 0 15px 0';
        
        const desc = document.createElement('p');
        desc.textContent = 'Roll a 5 or 6 to undo your move.';
        desc.style.margin = '0 0 20px 0';

        const resultText = document.createElement('div');
        resultText.id = 'takeback-result';
        resultText.style.cssText = 'font-size: 20px; font-weight: bold; margin-bottom: 20px;';

        const btnContainer = document.createElement('div');
        
        const rollBtn = document.createElement('button');
        rollBtn.id = 'roll-takeback';
        rollBtn.textContent = 'Roll Dice';
        rollBtn.style.cssText = 'background: #FF9800; color: white; padding: 10px 20px; border: none; border-radius: 5px; font-weight: bold; cursor: pointer; margin-right: 10px;';

        const closeBtn = document.createElement('button');
        closeBtn.id = 'close-takeback';
        closeBtn.textContent = 'Cancel';
        closeBtn.style.cssText = 'background: #666; color: white; padding: 10px 20px; border: none; border-radius: 5px; font-weight: bold; cursor: pointer;';
        
        btnContainer.appendChild(rollBtn);
        btnContainer.appendChild(closeBtn);
        dialog.appendChild(title);
        dialog.appendChild(desc);
        dialog.appendChild(resultText);
        dialog.appendChild(btnContainer);
        document.body.appendChild(dialog);

        // Define what happens when the dice roll
        const processRoll = async (result) => {
            rollBtn.style.display = 'none';
            resultText.textContent = "Rolling...";
            resultText.style.color = 'black';

            let rolls = 0;
            const rollInterval = setInterval(() => {
                resultText.textContent = `Rolling... ${Math.floor(Math.random() * 6) + 1}`;
                rolls++;
                if (rolls > 15) {
                    clearInterval(rollInterval);
                    
                    if (result === 5 || result === 6) {
                        resultText.textContent = `Success! ${result} - Move undone!`;
                        resultText.style.color = 'green';
                        
                        if (!this.network || !this.network.connection || this.network.isHost) {
                            this.undoMove(false);
                            if (this.settings.autoFlip) this.flipBoard();
                            if (this.network && this.network.isHost) {
                                setTimeout(() => { this.network.broadcastState(); }, 500);
                            }
                        }
                    } else {
                        resultText.textContent = `Failure! ${result} - Takeback denied!`;
                        resultText.style.color = 'red';
                    }
                    closeBtn.textContent = 'Close';
                }
            }, 100);
        };

        // Run the roll (either Synced from network, or Local button click)
        if (syncedResult !== null) {
            processRoll(syncedResult);
        } else {
            rollBtn.onclick = () => {
                const result = Math.floor(Math.random() * 6) + 1;
                if (this.network && this.network.connection) {
                    if (this.network.isHost) this.network.sendHostAction('SYNC_TAKEBACK_ROLL', result);
                    else this.network.sendAction('SYNC_TAKEBACK_ROLL', result);
                }
                processRoll(result);
            };
        }

        closeBtn.onclick = () => {
            if (dialog) dialog.remove();
        };
    }

    // Screen management
    showScreen(screenId) {
        document.querySelectorAll('.screen').forEach(screen => {
            screen.classList.remove('active');
        });
        document.getElementById(screenId).classList.add('active');

        if (screenId === 'game-screen') {
            this.updateUI();
        }
    }

    startGame() {
        this.newGame();
        this.showScreen('game-screen');
        this.updateDebugButton();
    }

    showSettings() {
        // Load current settings into UI
        document.getElementById('custom-images').checked = this.settings.customImages;
        document.getElementById('auto-flip').checked = this.settings.autoFlip;
        document.getElementById('annihilation-mode').checked = this.settings.annihilationMode;
        document.getElementById('debug-mode').checked = this.settings.debugMode;
        this.showScreen('settings-screen');
    }

    saveSettings() {
        this.settings.customImages = document.getElementById('custom-images').checked;
        this.settings.autoFlip = document.getElementById('auto-flip').checked;
        this.settings.annihilationMode = document.getElementById('annihilation-mode').checked;
        this.settings.debugMode = document.getElementById('debug-mode').checked;
        this.saveSettingsToStorage();
        this.showScreen('main-menu');
        this.updateDebugButton();

        // --- NEW: Sync Debug mode to opponent ---
        if (this.network && this.network.connection) {
            if (this.network.isHost) {
                this.network.sendHostAction('TOGGLE_DEBUG', this.settings.debugMode);
            } else {
                this.network.sendAction('TOGGLE_DEBUG', this.settings.debugMode);
            }
        }
    }

    // Update debug button visibility based on settings
    updateDebugButton() {
        // Remove existing debug button if it exists
        const existingButton = document.getElementById('debug-button');
        if (existingButton) {
            existingButton.remove();
        }

        // Create new debug button if debug mode is enabled and we're in game screen
        if (this.settings.debugMode && document.getElementById('game-screen').classList.contains('active')) {
            const debugButton = document.createElement('button');
            debugButton.id = 'debug-button';
            debugButton.className = 'debug-button';
            debugButton.textContent = 'Debug Mode';
            debugButton.addEventListener('click', () => this.showDebugDialog());

            // Add to game layout
            const gameLayout = document.querySelector('.game-layout');
            if (gameLayout) {
                gameLayout.appendChild(debugButton);
            }
        }
    }

    // Clean up any existing debug event listeners
    cleanupDebugEventListeners() {
        // Remove debug placement highlighting and event listeners
        document.querySelectorAll('.square').forEach(square => {
            square.classList.remove('debug-placement', 'debug-delete', 'enemy-target', 'valid-placement');
            // Note: We can't easily remove specific event listeners, but the classes are removed
        });
    }

    // Show debug dialog with various debug options
    showDebugDialog() {
        // Clean up any existing debug event listeners
        this.cleanupDebugEventListeners();

        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #333;
            color: white;
            padding: 20px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6);
            z-index: 4000;
            text-align: center;
            font-family: Arial, sans-serif;
            max-width: 300px;
            width: auto;
        `;

        const title = document.createElement('h2');
        title.textContent = '🐛 Debug Mode 🐛';
        title.style.cssText = 'margin-bottom: 20px; color: #FFD700;';

        const buttonsContainer = document.createElement('div');
        buttonsContainer.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px;';

        // Place piece button
        const placePieceBtn = document.createElement('button');
        placePieceBtn.textContent = '🎯 Place Piece';
        placePieceBtn.style.cssText = `
            padding: 12px;
            background: #4CAF50;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background 0.3s;
        `;
        placePieceBtn.addEventListener('click', () => {
            dialog.remove();
            this.showPlacePieceDialog();
        });

        // Delete piece button
        const deletePieceBtn = document.createElement('button');
        deletePieceBtn.textContent = '🗑️ Delete Piece';
        deletePieceBtn.style.cssText = `
            padding: 12px;
            background: #f44336;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background 0.3s;
        `;
        deletePieceBtn.addEventListener('click', () => {
            dialog.remove();
            this.showDeletePieceDialog();
        });

        // Rig dice button
        const rigDiceBtn = document.createElement('button');
        rigDiceBtn.textContent = '🎲 Rig Dice';
        rigDiceBtn.style.cssText = `
            padding: 12px;
            background: #2196F3;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background 0.3s;
        `;
        rigDiceBtn.addEventListener('click', () => {
            dialog.remove();
            this.showRigDiceDialog();
        });

        // Skip turn button
        const skipTurnBtn = document.createElement('button');
        skipTurnBtn.textContent = '⏭️ Skip Turn';
        skipTurnBtn.style.cssText = `
            padding: 12px;
            background: #FF9800;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            font-weight: bold;
            transition: background 0.3s;
        `;
        skipTurnBtn.addEventListener('click', () => {
            dialog.remove();
            if (this.network && !this.network.isHost) {
                this.network.sendAction('GUEST_DEBUG_ACTION', { type: 'SKIP_TURN' });
            } else {
                this.skipTurn();
            }
        });

        buttonsContainer.appendChild(placePieceBtn);
        buttonsContainer.appendChild(deletePieceBtn);
        buttonsContainer.appendChild(rigDiceBtn);
        buttonsContainer.appendChild(skipTurnBtn);

        const closeBtn = document.createElement('button');
        closeBtn.textContent = '❌ Close';
        closeBtn.style.cssText = `
            padding: 10px 20px;
            background: #666;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            margin-top: 10px;
        `;
        closeBtn.addEventListener('click', () => dialog.remove());

        dialog.appendChild(title);
        dialog.appendChild(buttonsContainer);
        dialog.appendChild(closeBtn);
        document.body.appendChild(dialog);
        // --- ADD RAGE BUTTON ---
        const addRageBtn = document.createElement('button');
        addRageBtn.textContent = '🔥 +10 Rage';
        addRageBtn.style.cssText = `
            padding: 12px; background: #FF5722; color: white; border: none;
            border-radius: 8px; cursor: pointer; font-size: 14px; font-weight: bold;
        `;
        addRageBtn.addEventListener('click', () => {
            dialog.remove();
            if (this.network && !this.network.isHost) {
                this.network.sendAction('GUEST_DEBUG_ACTION', { type: 'ADD_RAGE', rageAmount: 10 });
            } else {
                this.rage.white += 10;
                this.rage.black += 10;
                this.updateRageDisplay();
                this.setGameStatus('Added 10 Rage to both players!');
                if (this.network && this.network.isHost) this.network.broadcastState();
            }
        });

        buttonsContainer.appendChild(addRageBtn); // Add this right above the other appendChilds
    }

    // Show place piece dialog
    showPlacePieceDialog() {
        const dialog = document.createElement('div');
        dialog.classList.add('debug-placement-dialog');
        dialog.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #333;
            color: white;
            padding: 20px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6);
            z-index: 4000;
            text-align: center;
            font-family: Arial, sans-serif;
            max-width: 300px;
            width: auto;
        `;

        const title = document.createElement('h3');
        title.textContent = 'Place Any Piece';
        title.style.cssText = 'margin-bottom: 20px; color: #FFD700;';

        const instruction = document.createElement('p');
        instruction.textContent = 'Select a piece type, then click a square to place it there';
        instruction.style.cssText = 'margin-bottom: 20px; color: #CCC;';

        // Piece selection
        const pieceSelector = document.createElement('div');
        pieceSelector.style.cssText = 'display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-bottom: 20px;';

        const pieces = [
            {type: PIECE_TYPES.PAWN, color: COLORS.WHITE, symbol: '♙'},
            {type: PIECE_TYPES.PAWN, color: COLORS.BLACK, symbol: '♟'},
            {type: PIECE_TYPES.KNIGHT, color: COLORS.WHITE, symbol: '♘'},
            {type: PIECE_TYPES.KNIGHT, color: COLORS.BLACK, symbol: '♞'},
            {type: PIECE_TYPES.BISHOP, color: COLORS.WHITE, symbol: '♗'},
            {type: PIECE_TYPES.BISHOP, color: COLORS.BLACK, symbol: '♝'},
            {type: PIECE_TYPES.ROOK, color: COLORS.WHITE, symbol: '♖'},
            {type: PIECE_TYPES.ROOK, color: COLORS.BLACK, symbol: '♜'},
            {type: PIECE_TYPES.QUEEN, color: COLORS.WHITE, symbol: '♕'},
            {type: PIECE_TYPES.QUEEN, color: COLORS.BLACK, symbol: '♛'},
            {type: PIECE_TYPES.KING, color: COLORS.WHITE, symbol: '♔'},
            {type: PIECE_TYPES.KING, color: COLORS.BLACK, symbol: '♚'},
            {type: PIECE_TYPES.MEGA_KNIGHT, color: COLORS.WHITE, symbol: 'M'},
            {type: PIECE_TYPES.MEGA_KNIGHT, color: COLORS.BLACK, symbol: 'M'},
            {type: PIECE_TYPES.MUSKETEER, color: COLORS.WHITE, symbol: 'm'},
            {type: PIECE_TYPES.MUSKETEER, color: COLORS.BLACK, symbol: 'm'},
            {type: PIECE_TYPES.HOMELESS_MAN, color: COLORS.WHITE, symbol: 'H'},
            {type: PIECE_TYPES.HOMELESS_MAN, color: COLORS.BLACK, symbol: 'H'},
            {type: PIECE_TYPES.MEXICAN, color: COLORS.WHITE, symbol: 'X'},
            {type: PIECE_TYPES.MEXICAN, color: COLORS.BLACK, symbol: 'X'},
            {type: PIECE_TYPES.LA_CUCARACHA, color: COLORS.WHITE, symbol: 'C'},
            {type: PIECE_TYPES.LA_CUCARACHA, color: COLORS.BLACK, symbol: 'C'},
            {type: PIECE_TYPES.FREDDY_FAZBEAR, color: COLORS.WHITE, symbol: 'F'},
    {type: PIECE_TYPES.FREDDY_FAZBEAR, color: COLORS.BLACK, symbol: 'F'},
    {type: PIECE_TYPES.ROYAL_GHOST, color: COLORS.WHITE, symbol: 'G'},
    {type: PIECE_TYPES.ROYAL_GHOST, color: COLORS.BLACK, symbol: 'G'},
    {type: PIECE_TYPES.BABY, color: COLORS.WHITE, symbol: '👶'},
            {type: PIECE_TYPES.BABY, color: COLORS.BLACK, symbol: '👶'},
            {type: PIECE_TYPES.WALL, color: COLORS.WHITE, symbol: '🧱'},
            {type: PIECE_TYPES.WALL, color: COLORS.BLACK, symbol: '🧱'},
            {type: PIECE_TYPES.IRS_AGENT, color: COLORS.WHITE, symbol: 'I'},
            {type: PIECE_TYPES.IRS_AGENT, color: COLORS.BLACK, symbol: 'I'},
            {type: PIECE_TYPES.WAIFU, color: COLORS.WHITE, symbol: 'W'},
            {type: PIECE_TYPES.WAIFU, color: COLORS.BLACK, symbol: 'W'},
            {type: PIECE_TYPES.SAUL_GOODMAN, color: COLORS.WHITE, symbol: 'S'},
            {type: PIECE_TYPES.SAUL_GOODMAN, color: COLORS.BLACK, symbol: 'S'}
        ];

        this.selectedDebugPiece = null;

        pieces.forEach(piece => {
            const pieceBtn = document.createElement('button');
            pieceBtn.textContent = piece.symbol;
            pieceBtn.style.cssText = `
                width: 40px;
                height: 40px;
                font-size: 20px;
                background: #555;
                color: white;
                border: 2px solid #777;
                border-radius: 5px;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
            `;
            pieceBtn.addEventListener('click', () => {
                // Remove selection from all buttons
                pieceSelector.querySelectorAll('button').forEach(btn => {
                    btn.style.borderColor = '#777';
                    btn.style.background = '#555';
                });
                // Select this button
                pieceBtn.style.borderColor = '#FFD700';
                pieceBtn.style.background = '#666';
                this.selectedDebugPiece = piece;
            });
            pieceSelector.appendChild(pieceBtn);
        });

        const closeBtn = document.createElement('button');
        closeBtn.textContent = 'Cancel';
        closeBtn.style.cssText = `
            padding: 10px 20px;
            background: #666;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            margin-top: 10px;
        `;
        closeBtn.addEventListener('click', () => {
            dialog.remove();
            // Clean up debug event listeners
            this.cleanupDebugEventListeners();
        });

        dialog.appendChild(title);
        dialog.appendChild(instruction);
        dialog.appendChild(pieceSelector);
        dialog.appendChild(closeBtn);
        document.body.appendChild(dialog);

        // Set active flag
        this.debugPlacementActive = true;

        // Add click handlers to squares for placement
        document.querySelectorAll('.square').forEach(square => {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);
            if (!this.board.getPiece({x, y})) {
                square.classList.add('debug-placement');
                const clickHandler = () => {
                    if (this.selectedDebugPiece && this.debugPlacementActive) {
                        let pieceClass;
                        switch (this.selectedDebugPiece.type) {
                            case PIECE_TYPES.PAWN: pieceClass = Pawn; break;
                            case PIECE_TYPES.KNIGHT: pieceClass = Knight; break;
                            case PIECE_TYPES.BISHOP: pieceClass = Bishop; break;
                            case PIECE_TYPES.ROOK: pieceClass = Rook; break;
                            case PIECE_TYPES.QUEEN: pieceClass = Queen; break;
                            case PIECE_TYPES.KING: pieceClass = King; break;
                            case PIECE_TYPES.MEGA_KNIGHT: pieceClass = MegaKnight; break;
                            case PIECE_TYPES.MUSKETEER: pieceClass = Musketeer; break;
                            case PIECE_TYPES.HOMELESS_MAN: pieceClass = HomelessMan; break;
                            case PIECE_TYPES.MEXICAN: pieceClass = Mexican; break;
                            case PIECE_TYPES.LA_CUCARACHA: pieceClass = LaCucaracha; break;
                            case PIECE_TYPES.FREDDY_FAZBEAR: pieceClass = FreddyFazbear; break;
                            case PIECE_TYPES.ROYAL_GHOST: pieceClass = RoyalGhost; break;
                            case PIECE_TYPES.BABY: pieceClass = Baby; break;
                            case PIECE_TYPES.WALL: pieceClass = Wall; break;
                            case PIECE_TYPES.IRS_AGENT: pieceClass = IRSAgent; break;
                            case PIECE_TYPES.WAIFU: pieceClass = Waifu; break;
                            case PIECE_TYPES.SAUL_GOODMAN: pieceClass = SaulGoodman; break;
                        }
                        this.board.setPiece({x, y}, new pieceClass(this.selectedDebugPiece.color));

                            // Set up special abilities for homeless man
                            if (this.selectedDebugPiece.type === PIECE_TYPES.HOMELESS_MAN) {
                                this.specialAbilities.homelessMen.push({position: {x, y}, color: this.selectedDebugPiece.color});
                            }

                        this.debugPlacementActive = false;
                        this.selectedDebugPiece = null;
                        dialog.remove();
                        // Remove all debug event listeners and classes
                        document.querySelectorAll('.square').forEach(s => {
                            s.classList.remove('debug-placement');
                        });
                        this.updateUI();
                        if (this.network && this.network.isHost) this.network.broadcastState();
                    }
                };
                square.addEventListener('click', clickHandler);
            }
        });
    }

    // Show delete piece dialog
    showDeletePieceDialog() {
        const dialog = document.createElement('div');
        dialog.classList.add('debug-delete-dialog');
        dialog.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: #333;
            color: white;
            padding: 20px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6);
            z-index: 4000;
            text-align: center;
            font-family: Arial, sans-serif;
            max-width: 300px;
            width: auto;
        `;

        const title = document.createElement('h3');
        title.textContent = 'Delete Piece';
        title.style.cssText = 'margin-bottom: 20px; color: #FFD700;';

        const instruction = document.createElement('p');
        instruction.textContent = 'Click any piece to delete it';
        instruction.style.cssText = 'margin-bottom: 20px; color: #CCC;';

        const closeBtn = document.createElement('button');
        closeBtn.textContent = 'Cancel';
        closeBtn.style.cssText = `
            padding: 10px 20px;
            background: #666;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
        `;
        closeBtn.addEventListener('click', () => {
            dialog.remove();
            // Clean up debug event listeners
            this.cleanupDebugEventListeners();
        });

        dialog.appendChild(title);
        dialog.appendChild(instruction);
        dialog.appendChild(closeBtn);
        document.body.appendChild(dialog);

        // Highlight pieces for deletion and set active flag
        this.debugDeleteActive = true;
        document.querySelectorAll('.square').forEach(square => {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);
            const piece = this.board.getPiece({x, y});

            if (piece) {
                square.classList.add('debug-delete');
            }
        });
    }

    // Show rig dice dialog
    showRigDiceDialog() {
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: #333;
            color: white;
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6);
            z-index: 4000;
            text-align: center;
            font-family: Arial, sans-serif;
            max-width: 400px;
        `;

        const title = document.createElement('h3');
        title.textContent = 'Rig Dice Rolls';
        title.style.cssText = 'margin-bottom: 20px; color: #FFD700;';

        const inputContainer = document.createElement('div');
        inputContainer.style.cssText = 'margin-bottom: 20px;';

        // First roll inputs
        const firstRollTitle = document.createElement('h4');
        firstRollTitle.textContent = 'First Roll (initial)';
        firstRollTitle.style.cssText = 'margin-bottom: 10px; color: #CCC; font-size: 16px;';

        const firstRollContainer = document.createElement('div');
        firstRollContainer.style.cssText = 'display: flex; justify-content: center; gap: 20px; margin-bottom: 15px;';

        const firstDie1Input = document.createElement('input');
        firstDie1Input.type = 'number';
        firstDie1Input.min = 1;
        firstDie1Input.max = 6;
        firstDie1Input.value = 1;
        firstDie1Input.placeholder = 'Die 1';
        firstDie1Input.style.cssText = 'width: 60px; padding: 5px; text-align: center;';

        const firstDie2Input = document.createElement('input');
        firstDie2Input.type = 'number';
        firstDie2Input.min = 1;
        firstDie2Input.max = 6;
        firstDie2Input.value = 1;
        firstDie2Input.placeholder = 'Die 2';
        firstDie2Input.style.cssText = 'width: 60px; padding: 5px; text-align: center;';

        firstRollContainer.appendChild(firstDie1Input);
        firstRollContainer.appendChild(firstDie2Input);

        // Reroll inputs
        const rerollTitle = document.createElement('h4');
        rerollTitle.textContent = 'Reroll (if triggered)';
        rerollTitle.style.cssText = 'margin-bottom: 10px; color: #CCC; font-size: 16px;';

        const rerollContainer = document.createElement('div');
        rerollContainer.style.cssText = 'display: flex; justify-content: center; gap: 20px; margin-bottom: 15px;';

        const rerollDie1Input = document.createElement('input');
        rerollDie1Input.type = 'number';
        rerollDie1Input.min = 1;
        rerollDie1Input.max = 6;
        rerollDie1Input.value = 1;
        rerollDie1Input.placeholder = 'Die 1';
        rerollDie1Input.style.cssText = 'width: 60px; padding: 5px; text-align: center;';

        const rerollDie2Input = document.createElement('input');
        rerollDie2Input.type = 'number';
        rerollDie2Input.min = 1;
        rerollDie2Input.max = 6;
        rerollDie2Input.value = 1;
        rerollDie2Input.placeholder = 'Die 2';
        rerollDie2Input.style.cssText = 'width: 60px; padding: 5px; text-align: center;';

        rerollContainer.appendChild(rerollDie1Input);
        rerollContainer.appendChild(rerollDie2Input);

        const totalDisplay = document.createElement('p');
        totalDisplay.textContent = `First total: ${parseInt(firstDie1Input.value) + parseInt(firstDie2Input.value)} | Reroll total: ${parseInt(rerollDie1Input.value) + parseInt(rerollDie2Input.value)}`;
        totalDisplay.style.cssText = 'margin: 10px 0; color: #CCC; font-size: 14px;';

        const updateTotal = () => {
            totalDisplay.textContent = `First total: ${parseInt(firstDie1Input.value) + parseInt(firstDie2Input.value)} | Reroll total: ${parseInt(rerollDie1Input.value) + parseInt(rerollDie2Input.value)}`;
        };

        firstDie1Input.addEventListener('input', updateTotal);
        firstDie2Input.addEventListener('input', updateTotal);
        rerollDie1Input.addEventListener('input', updateTotal);
        rerollDie2Input.addEventListener('input', updateTotal);

        const buttonContainer = document.createElement('div');
        buttonContainer.style.cssText = 'display: flex; justify-content: center; gap: 10px;';

        const rigFirstBtn = document.createElement('button');
        rigFirstBtn.textContent = 'Rig First Roll';
        rigFirstBtn.style.cssText = `
            padding: 10px 16px;
            background: #4CAF50;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
        `;
        rigFirstBtn.addEventListener('click', () => {
            const die1 = parseInt(firstDie1Input.value);
            const die2 = parseInt(firstDie2Input.value);
            if (die1 >= 1 && die1 <= 6 && die2 >= 1 && die2 <= 6) {
                this.riggedRoll = [die1, die2];
                this.setGameStatus(`Next first roll rigged: ${die1} + ${die2} = ${die1 + die2}`);
                dialog.remove();
            }
        });

        const rigRerollBtn = document.createElement('button');
        rigRerollBtn.textContent = 'Rig Reroll';
        rigRerollBtn.style.cssText = `
            padding: 10px 16px;
            background: #FF9800;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
        `;
        rigRerollBtn.addEventListener('click', () => {
            const die1 = parseInt(rerollDie1Input.value);
            const die2 = parseInt(rerollDie2Input.value);
            if (die1 >= 1 && die1 <= 6 && die2 >= 1 && die2 <= 6) {
                this.riggedReroll = [die1, die2];
                this.setGameStatus(`Next reroll rigged: ${die1} + ${die2} = ${die1 + die2}`);
                dialog.remove();
            }
        });

        const rigBothBtn = document.createElement('button');
        rigBothBtn.textContent = 'Rig Both Rolls';
        rigBothBtn.style.cssText = `
            padding: 10px 16px;
            background: #2196F3;
            color: white;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 13px;
            font-weight: bold;
        `;
        rigBothBtn.addEventListener('click', () => {
            const firstDie1 = parseInt(firstDie1Input.value);
            const firstDie2 = parseInt(firstDie2Input.value);
            const rerollDie1 = parseInt(rerollDie1Input.value);
            const rerollDie2 = parseInt(rerollDie2Input.value);
            if (firstDie1 >= 1 && firstDie1 <= 6 && firstDie2 >= 1 && firstDie2 <= 6 &&
                rerollDie1 >= 1 && rerollDie1 <= 6 && rerollDie2 >= 1 && rerollDie2 <= 6) {
                this.riggedRoll = [firstDie1, firstDie2];
                this.riggedReroll = [rerollDie1, rerollDie2];
                this.setGameStatus(`Next rolls rigged: ${firstDie1}+${firstDie2} → ${rerollDie1}+${rerollDie2}`);
                dialog.remove();
            }
        });

        buttonContainer.appendChild(rigFirstBtn);
        buttonContainer.appendChild(rigRerollBtn);
        buttonContainer.appendChild(rigBothBtn);

        const closeBtn = document.createElement('button');
        closeBtn.textContent = 'Cancel';
        closeBtn.style.cssText = `
            padding: 12px 24px;
            background: #666;
            color: white;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-size: 14px;
            margin-top: 20px;
        `;
        closeBtn.addEventListener('click', () => dialog.remove());

        inputContainer.appendChild(firstRollTitle);
        inputContainer.appendChild(firstRollContainer);
        inputContainer.appendChild(rerollTitle);
        inputContainer.appendChild(rerollContainer);

        dialog.appendChild(title);
        dialog.appendChild(inputContainer);
        dialog.appendChild(totalDisplay);
        dialog.appendChild(buttonContainer);
        dialog.appendChild(closeBtn);
        document.body.appendChild(dialog);
    }

    // Skip current turn
    skipTurn() {
        this.setGameStatus(`Turn skipped`);
        this.processTurnSwitch();
    
        // --- FIX: Reset pawn placement flag ---
        this.specialAbilities.pawnPlacedThisTurn = false;
        this.currentBabyTargets = null;
        this.setGameStatus(`Turn skipped - now ${this.currentTurn.charAt(0).toUpperCase() + this.currentTurn.slice(1)}'s turn`);
        this.updateUI();

        if (this.settings.autoFlip) {
            this.flipBoard();
        }
        if (this.network && this.network.isHost) this.network.broadcastState();
    }

    // Settings persistence
    loadSettings() {
        const saved = localStorage.getItem('chessSettings');
        if (saved) {
            this.settings = JSON.parse(saved);
        }
    }

    saveSettingsToStorage() {
        localStorage.setItem('chessSettings', JSON.stringify(this.settings));
    }

    // Board flipping
    flipBoard() {
        const boardElement = document.querySelector('.board');
        boardElement.classList.toggle('flipped');
    }

    // Check if a custom image exists
    async checkImageExists(imageName) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                // Check if the image actually has dimensions (prevents loading broken files)
                if (img.width > 0 && img.height > 0) {
                    resolve(true);
                } else {
                    resolve(false);
                }
            };
            img.onerror = () => resolve(false);
            img.src = imageName;
        });
    }

    // Initialize the piece bar UI
    initializePieceBar() {
        const pieceSlots = document.getElementById('piece-slots');
        pieceSlots.innerHTML = '';

        // Create 8 slots
        for (let i = 0; i < 8; i++) {
            const slot = document.createElement('div');
            slot.className = 'piece-slot';
            slot.dataset.index = i;
            pieceSlots.appendChild(slot);
        }

        this.updatePieceBar();
    }

    // Update the piece bar display
    updatePieceBar() {
        const slots = document.querySelectorAll('.piece-slot');

        // Clear all slots
        slots.forEach(slot => {
            slot.className = 'piece-slot empty';
            slot.textContent = '';
        });

        // Fill white pieces (first 4 slots)
        for (let i = 0; i < this.pieceBar.white; i++) {
            slots[i].className = 'piece-slot white-piece';
            slots[i].textContent = '♙'; // White pawn symbol
        }

        // Fill black pieces (last 4 slots)
        for (let i = 0; i < this.pieceBar.black; i++) {
            slots[7 - i].className = 'piece-slot black-piece';
            slots[7 - i].textContent = '♟'; // Black pawn symbol
        }

        // Check for auto mega knight placement
        this.checkAutoMegaKnightPlacement();
    }

    // Check if any player should get a mega knight for reaching 8 pieces
    checkAutoMegaKnightPlacement() {
        // Check white player - only trigger if they don't currently have a mega knight
        if (this.pieceBar.white >= 8 && !this.hasMegaKnight.white) {
            this.offerMegaKnightPlacement(COLORS.WHITE);
        }

        // Check black player - only trigger if they don't currently have a mega knight
        if (this.pieceBar.black >= 8 && !this.hasMegaKnight.black) {
            this.offerMegaKnightPlacement(COLORS.BLACK);
        }
    }

    // Offer mega knight placement to a player
    async offerMegaKnightPlacement(color) {
        this.setGameStatus(`${color.charAt(0).toUpperCase() + color.slice(1)} earned a Mega Knight for reaching 8 pieces in bar!`);
        await new Promise(resolve => setTimeout(resolve, 1500));
        this.setGameStatus('');

        this.hasMegaKnight[color] = true;

        // MULTIPLAYER ROUTING
        if (this.network && this.network.connection) {
            if (this.network.isHost && color === 'black') {
                this.network.sendHostAction('REQUEST_PLACEMENT', { type: 'mega_knight' });
                this.network.pendingPlacementResolve = (coords) => {
                    this.board.setPiece(coords, new MegaKnight('black'));
                    this.updateUI();
                    this.network.broadcastState();
                };
                return;
            }
            if (!this.network.isHost && color === 'black') {
                return; // Guest waits for Host to send REQUEST_PLACEMENT
            }
        }

        await this.showMegaKnightPlacementDialog(color);
    }

    // Show manual mega knight placement dialog
    async showMegaKnightPlacementDialog(color) {
        return new Promise((resolve) => {
            // Clear any existing dialogs first
            const existingDialogs = document.querySelectorAll('[style*="z-index: 3000"]');
            existingDialogs.forEach(dialog => dialog.remove());

            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed;
                bottom: -300px;
                right: -500px;
                background: #4CAF50;
                color: white;
                padding: 30px;
                border-radius: 15px;
                box-shadow: 0 6px 25px rgba(0,0,0,0.4);
                z-index: 3000;
                text-align: center;
                font-family: Arial, sans-serif;
                font-size: 20px;
                font-weight: bold;
                max-width: 400px;
                width: auto;
                border: 3px solid #45a049;
            `;

            const title = document.createElement('div');
            title.textContent = '🏆 MEGA KNIGHT EARNED! 🏆';
            title.style.cssText = 'font-size: 24px; margin-bottom: 15px; color: #333;';

            const instruction = document.createElement('div');
            instruction.textContent = `Choose where to place your ${color} Mega Knight`;
            instruction.style.cssText = 'font-size: 18px; margin-bottom: 15px; color: #333;';

            const skipText = document.createElement('div');
            skipText.textContent = '(ESC to skip placement)';
            skipText.style.cssText = 'font-size: 14px; color: #666; font-style: italic; margin-top: 10px;';

            dialog.appendChild(title);
            dialog.appendChild(instruction);
            dialog.appendChild(skipText);
            document.body.appendChild(dialog);

            // Highlight valid squares (any empty square)
            const squares = document.querySelectorAll('.square');
            let hasValidSquares = false;

            squares.forEach(square => {
                const x = parseInt(square.dataset.x);
                const y = parseInt(square.dataset.y);

                // Valid if empty
                if (!this.board.getPiece({x, y})) {
                    square.classList.add('valid-placement');
                    hasValidSquares = true;
                }
            });

            if (!hasValidSquares) {
                instruction.textContent = 'No empty squares available for mega knight placement';
                skipText.textContent = '(Auto-skipping...)';
                setTimeout(() => {
                    dialog.remove();
                    squares.forEach(s => s.classList.remove('valid-placement'));
                    resolve();
                }, 2000);
                return;
            }

            // Handle square clicks for placement
            const handlePlacement = (event) => {
                if (!event.target.classList.contains('square')) return;
                
                const x = parseInt(event.target.dataset.x);
                const y = parseInt(event.target.dataset.y);

                // Check if the square is valid for placement
                if (!this.board.getPiece({x, y})) {
                    // Place the mega knight
                    this.board.setPiece({x, y}, new MegaKnight(color));
                    this.audio.megaKnightPlace.play().catch(e => console.log('Audio play error:', e));

                    dialog.remove();
                    // Remove highlighting
                    squares.forEach(s => s.classList.remove('valid-placement'));
                    this.updateUI();
                    
                    // Clean up event listeners
                    document.removeEventListener('click', handlePlacement);
                    document.removeEventListener('keydown', handleKeyPress);
                    
                    resolve();
                }
            };

            // Handle ESC key to skip placement
            const handleKeyPress = (event) => {
                if (event.key === 'Escape') {
                    dialog.remove();
                    squares.forEach(s => s.classList.remove('valid-placement'));
                    this.updateUI();
                    
                    // Clean up event listeners
                    document.removeEventListener('click', handlePlacement);
                    document.removeEventListener('keydown', handleKeyPress);
                    
                    resolve();
                }
            };

            // Add event listeners
            document.addEventListener('click', handlePlacement);
            document.addEventListener('keydown', handleKeyPress);
        });
    }

    // Helper: Check if two dice are doubles
    isDoubleRoll(die1, die2) {
        return die1 === die2;
    }

    // Helper: Add roll to history and check for sequences
    addRollToHistory(die1, die2) {
        // Add new roll to history, keep only last 2
        this.diceRollHistory.push([die1, die2]);
        if (this.diceRollHistory.length > 2) {
            this.diceRollHistory.shift(); // Remove oldest
        }

        // Return the sequence if we have 2 rolls
        if (this.diceRollHistory.length === 2) {
            return this.diceRollHistory[0].concat(this.diceRollHistory[1]);
        }
        return null;
    }

    // Handle sequence-based abilities
    async handleSequenceAbilities(sequence, resultText) {
        const sequenceKey = sequence.join(',');
        const ability = this.SEQUENCE_ABILITIES[sequenceKey];

        // --- FIX: Define isActivePlayer so the game doesn't crash ---
        const isActivePlayer = (!this.network || !this.network.connection) || 
                             (this.currentTurn === COLORS.WHITE ? this.network.isHost : !this.network.isHost);

        if (ability) {
            switch (ability) {
                case 'homelessMan':
                    resultText.textContent = `Homeless Man Placement! Choose where to place it`;
                    resultText.style.color = 'green';
                    await this.placeHomelessMan();
                    break;
                case 'queenSacrifice':
                    resultText.textContent = `Queen Sacrifice! Choose queen to sacrifice`;
                    resultText.style.color = 'red';
                    await this.showQueenSacrificeDialog();
                    break;
                case 'superEnPassant':
                    resultText.textContent = `Super En Passant!`;
                    resultText.style.color = 'purple';
                    if (this.currentTurn === COLORS.WHITE) this.specialAbilities.superEnPassantWhite = true;
                    else this.specialAbilities.superEnPassantBlack = true;
                    break;
                case 'bishopEnhancement':
                    resultText.textContent = `Bishop Enhancement!`;
                    resultText.style.color = 'purple';
                    if (this.currentTurn === COLORS.WHITE) this.specialAbilities.bishopEnhancedWhite = true;
                    else this.specialAbilities.bishopEnhancedBlack = true;
                    break;
                case 'mexicanPlacement':
                    resultText.textContent = `Mexican Placement! Choose where to place your Mexican`;
                    resultText.style.color = 'green';
                    await this.placeMexican();
                    break;
                case 'megaKnight':
                    resultText.textContent = `Mega Knight! Choose a knight to promote`;
                    resultText.style.color = 'gold';
                    await this.showKnightPromotionDialog();
                    break;
                case 'freddyFazbear':
                    this.audio.biteOf87.play().catch(e => console.log(e));
                    resultText.textContent = `Freddy Fazbear! Choose where to place it`;
                    resultText.style.color = 'orange';
                    await this.placeFreddyFazbear();
                    break;
                case 'musketeer':
                    resultText.textContent = `Musketeer Promotion! Choose a bishop to promote`;
                    resultText.style.color = 'green';
                    await this.showBishopPromotionDialog();
                    break;
                case 'killEnemy':
                    resultText.textContent = `Kill Enemy Piece! Choose any enemy piece to destroy`;
                    resultText.style.color = 'red';
                    await this.killEnemyPiece();
                    break;
                case 'nuke':
                    resultText.textContent = `Nuke acquired! Use the Place button to deploy`;
                    resultText.style.color = 'red';
                    this.nukeCount[this.currentTurn]++;
                    break;
                case 'lebronJames':
                    resultText.textContent = `LeBron James acquired! Use the Place button.`;
                    resultText.style.color = '#9C27B0';
                    this.lebronCount[this.currentTurn]++;
                    break;
                case 'laCucaracha':
                    resultText.textContent = `La Cucaracha! Choose where to place it`;
                    resultText.style.color = 'purple';
                    await this.placeLaCucaracha();
                    break;
                case 'jobApplication':
                    resultText.textContent = `Job Application! Give an enemy a job (stun for 3 turns)`;
                    resultText.style.color = '#FFC107';
                    await this.giveJobApplication();
                    break;
                case 'theBaby':
                    resultText.textContent = `The Baby! Place it next to a Queen.`;
                    resultText.style.color = '#FF69B4'; 
                    await this.placeTheBaby();
                    break;
                case 'rageBonus':
                    resultText.textContent = `RAGEBAIT! +2 Rage!`;
                    resultText.style.color = '#ff4444';
                    this.rage[this.currentTurn] += 2;
                    this.updateRageDisplay();
                    this.triggerRagebaitMeme();
                    break;
                case 'placeWall':
                    resultText.textContent = `Build a Wall! Choose an empty square.`;
                    resultText.style.color = 'gray';
                    await this.placeWall();
                    break;
                case 'irsAgent':
                    resultText.textContent = `IRS Agent Promotion!`;
                    resultText.style.color = '#388E3C';
                    await this.showIRSPromotionDialog();
                    break;
                case 'waifu':
                    resultText.textContent = `Waifu Placement! Choose a square (Traps adjacent enemies)`;
                    resultText.style.color = '#FF4081';
                    await this.placeWaifu();
                    break;
                case 'saulGoodman':
                    resultText.textContent = `Saul Goodman! (Sets up legal liability zones)`;
                    resultText.style.color = '#FBC02D';
                    await this.placeSaulGoodman();
                    break;
                case 'impostor':
                    resultText.textContent = `There is an Impostor among us...`;
                    resultText.style.color = '#ff0000';
                    await this.placeImpostor();
                    break;
                case 'kirkified':
                    resultText.textContent = `KIRKIFIED!`;
                    resultText.style.color = '#ff9900';
                    this.triggerKirkifiedMeme();
                    break;
            }

            if (ability !== 'rageBonus') {
                const opponentColor = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
                if (this.pieceBar[this.currentTurn] < 8) this.pieceBar[this.currentTurn]++;
                if (this.pieceBar[opponentColor] > 0) this.pieceBar[opponentColor]--;
                this.updatePieceBar();
                if (this.network && this.network.isHost) this.network.broadcastState();
            }
            } else {
            resultText.textContent = `Sequence ${sequenceKey} - No special ability`;
            resultText.style.color = 'red';
        }
    }

    // Handle doubles ability (convert enemy piece on board)
    async handleDoubleRoll(resultText) {
        resultText.textContent = `Doubles! Convert any enemy piece to yours`;
        resultText.style.color = 'blue';
        await this.convertEnemyPiece();
    }

    // Convert enemy piece to your color
    // --- Add the bypass lock inside convertEnemyPiece ---
    async convertEnemyPiece() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            // --- MULTIPLAYER ROUTING: Host waits for Guest to choose ---
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (coords) => {
                    const piece = this.board.getPiece(coords);
                    if (piece) piece.color = 'black';
                    this.updateUI(); 
                    resolve();
                }; 
                return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
                background: #2196F3; color: white; padding: 25px;
                border-radius: 15px; box-shadow: 0 6px 25px rgba(0,0,0,0.4);
                z-index: 3000; text-align: center; font-family: Arial, sans-serif;
                font-weight: bold; min-width: 300px; border: 3px solid #0D47A1;
            `;
            dialog.innerHTML = `
                <div style="font-size: 24px; margin-bottom: 10px; color: #FFEB3B;">🔄 CONVERT ENEMY PIECE! 🔄</div>
                <div style="font-size: 16px;">Click any enemy piece to convert it to yours.</div>
            `;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x);
                const y = parseInt(square.dataset.y);
                const piece = this.board.getPiece({x, y});

                if (piece && piece.color !== this.currentTurn) {
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation();
                        cleanup();
                        
                        if (this.network && !this.network.isHost) {
                            this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        } else {
                            const p = this.board.getPiece({x, y});
                            if (p) p.color = this.currentTurn;
                            this.updateUI();
                        }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });
        });
    }

    // --- Add the bypass lock inside showQueenSacrificeDialog ---
    async showQueenSacrificeDialog() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; } // <--- Null safety unlock
                    this.board.setPiece(data.coords, null);
                    const enemyColor = 'white'; 
                    for (let y = 0; y < 8; y++) {
                        for (let x = 0; x < 8; x++) {
                            const p = this.board.getPiece({x,y});
                            if (p && p.color === enemyColor && p.type === PIECE_TYPES.ROOK) this.board.setPiece({x,y}, null);
                        }
                    }
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #b71c1c; color: #fff; padding: 25px; border-radius: 12px; border: 4px solid #ff5252; font-family: 'Arial Black', sans-serif; box-shadow: 0 0 40px rgba(183, 28, 28, 0.8); z-index: 3000; text-align: center; min-width: 300px;`;
            dialog.innerHTML = `<div style="font-size: 24px; margin-bottom: 10px;">🩸 THE SACRIFICE 🩸</div><div style="font-size: 14px; font-family: Arial;">Sacrifice your Queen to destroy ALL enemy rooks!</div>`;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            let queensFound = false;
            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x), y = parseInt(square.dataset.y);
                const p = this.board.getPiece({x, y});
                if (p && p.color === this.currentTurn && p.type === PIECE_TYPES.QUEEN) {
                    queensFound = true;
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation(); cleanup();
                        if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        else {
                            this.board.setPiece({x, y}, null);
                            const enemyColor = this.currentTurn === 'white' ? 'black' : 'white';
                            for (let cy = 0; cy < 8; cy++) {
                                for (let cx = 0; cx < 8; cx++) {
                                    const ep = this.board.getPiece({x:cx, y:cy});
                                    if (ep && ep.color === enemyColor && ep.type === PIECE_TYPES.ROOK) this.board.setPiece({x:cx,y:cy}, null);
                                }
                            }
                            this.updateUI();
                        }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });

            if (!queensFound) {
                dialog.innerHTML = `<div style="font-size: 20px;">No Queen to sacrifice!</div>`;
                setTimeout(() => { 
                    cleanup(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null }); // <--- Tell Host to unlock
                    resolve(); 
                }, 2000);
            }
        });
    }

    // Place pawn for roll of 2 (Also used for Roll of 7)
    async placePawnForRollOfTwo() { return this._universalPlacement(Pawn, `background: #fafafa; color: #333; border: 3px solid #4caf50; border-radius: 10px; font-family: Arial, sans-serif; box-shadow: 0 4px 15px rgba(0,0,0,0.2);`, `♙ TACTICAL ADVANTAGE ♙`, `Because of your piece disadvantage, place a free pawn.`); }

    // Handle roll of 2 for pawn placement
    async handleRollOfTwo(resultText) {
        const currentPieces = this.pieceBar[this.currentTurn];
        const opponentPieces = this.pieceBar[this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE];

        if (currentPieces > opponentPieces) {
            resultText.textContent = `Roll of 2! Place a pawn (you have advantage)`;
            resultText.style.color = 'green';
            await this.placePawnForRollOfTwo(); // REMOVED isActivePlayer guard
        } else {
            resultText.textContent = `Roll of 2 - No pawn placement (need more pieces in bar)`;
            resultText.style.color = 'orange';
        }
    }

    async handleRollOfSeven(resultText) {
        // Prevent multiple pawn placements in the same turn
        if (this.specialAbilities.pawnPlacedThisTurn) {
            resultText.textContent = `Roll of 7 - Already placed a pawn this turn`;
            resultText.style.color = 'orange';
            await new Promise(resolve => setTimeout(resolve, 1500));
            return;
        }

        const whitePieces = this.pieceBar.white;
        const blackPieces = this.pieceBar.black;

        // Check White Logic
        if (whitePieces > blackPieces) {
            const whitePawnCount = this.countPiecesOfType(PIECE_TYPES.PAWN, COLORS.WHITE);
            
            if (whitePawnCount < 8) {
                // White has advantage AND space for a pawn
                resultText.textContent = `Roll of 7! White can place a pawn (has more pieces in bar)`;
                resultText.style.color = 'green';

                // Temporarily change turn to white for placement
                const originalTurn = this.currentTurn;
                this.currentTurn = COLORS.WHITE;

                await this.placePawnForRollOfTwo();

                this.currentTurn = originalTurn;
            } else {
                // White has advantage but too many pawns
                resultText.textContent = `Roll of 7! White has advantage but already has 8 pawns`;
                resultText.style.color = 'orange';
                await new Promise(resolve => setTimeout(resolve, 1500));
            }

        // Check Black Logic
        } else if (blackPieces > whitePieces) {
            const blackPawnCount = this.countPiecesOfType(PIECE_TYPES.PAWN, COLORS.BLACK);

            if (blackPawnCount < 8) {
                // Black has advantage AND space for a pawn
                resultText.textContent = `Roll of 7! Black can place a pawn (has more pieces in bar)`;
                resultText.style.color = 'green';

                // Temporarily change turn to black for placement
                const originalTurn = this.currentTurn;
                this.currentTurn = COLORS.BLACK;

                await this.placePawnForRollOfTwo();

                this.currentTurn = originalTurn;
            } else {
                // Black has advantage but too many pawns
                resultText.textContent = `Roll of 7! Black has advantage but already has 8 pawns`;
                resultText.style.color = 'orange';
                await new Promise(resolve => setTimeout(resolve, 1500));
            }

        } else {
            // Equal pieces in bar
            resultText.textContent = `Roll of 7 - No pawn placement (players have equal pieces in bar)`;
            resultText.style.color = 'orange';
            await new Promise(resolve => setTimeout(resolve, 1500));
        }
    }

    // Check for pawn placement opportunities after every 7 roll
    async checkPawnPlacementAfterSeven() {
        // Prevent multiple pawn placements in the same turn
        if (this.specialAbilities.pawnPlacedThisTurn) {
            return;
        }

        const whitePieces = this.pieceBar.white;
        const blackPieces = this.pieceBar.black;

        // Check white player
        if (whitePieces > blackPieces) {
            const whitePawnCount = this.countPiecesOfType(PIECE_TYPES.PAWN, COLORS.WHITE);
            if (whitePawnCount < 8) {
                // Temporarily change currentTurn to white for pawn placement
                const originalTurn = this.currentTurn;
                this.currentTurn = COLORS.WHITE;
                await this.placePawnForRollOfTwo();
                this.currentTurn = originalTurn;
            }
        }

        // Check black player
        if (blackPieces > whitePieces) {
            const blackPawnCount = this.countPiecesOfType(PIECE_TYPES.PAWN, COLORS.BLACK);
            if (blackPawnCount < 8) {
                // Temporarily change currentTurn to black for pawn placement
                const originalTurn = this.currentTurn;
                this.currentTurn = COLORS.BLACK;
                await this.placePawnForRollOfTwo();
                this.currentTurn = originalTurn;
            }
        }
    }

    async rollTwoD6(syncedRolls = null) { return this.rollForPromotion(syncedRolls); }

    // --- Replace your existing rollForPromotion method with this sped-up version ---
    async rollForPromotion(syncedRolls = null) {
        this.isProcessingRoll = true;
        
        if (this.network && this.network.connection && syncedRolls === null) {
            if (this.currentTurn === 'black' && this.network.isHost) return;
            if (this.currentTurn === 'white' && !this.network.isHost) return;
        }

        let diceContainer = null;
        let resultText = null;

        try {
            if (this.diceRolledThisTurn) {
                if (syncedRolls === null) this.setGameStatus("Already rolled this turn!");
                return;
            }

            this.diceRolledThisTurn = true;

            let die1, die2, total;
            let reroll1 = null, reroll2 = null, rerollTotal = null;

            if (syncedRolls) {
                die1 = syncedRolls.die1; die2 = syncedRolls.die2;
                reroll1 = syncedRolls.reroll1; reroll2 = syncedRolls.reroll2;
            } else {
                if (this.riggedRoll) {
                    [die1, die2] = this.riggedRoll;
                    this.riggedRoll = null;
                    this.setGameStatus('');
                } else {
                    die1 = Math.floor(Math.random() * 6) + 1;
                    die2 = Math.floor(Math.random() * 6) + 1;
                }
                total = die1 + die2;

                const rerollTotals = [3, 5, 6, 7, 8, 9, 11];
                if (rerollTotals.includes(total)) {
                    if (this.riggedReroll) {
                        [reroll1, reroll2] = this.riggedReroll;
                        this.riggedReroll = null;
                    } else {
                        reroll1 = Math.floor(Math.random() * 6) + 1;
                        reroll2 = Math.floor(Math.random() * 6) + 1;
                    }
                }

                if (this.network && this.network.connection) {
                    const rollData = { die1, die2, reroll1, reroll2 };
                    if (this.network.isHost) this.network.sendHostAction('SYNC_DICE_ROLL', rollData);
                    else this.network.sendAction('SYNC_DICE_ROLL', rollData);
                }
            }

            total = die1 + die2;
            if (reroll1 !== null) rerollTotal = reroll1 + reroll2;

            diceContainer = document.createElement('div');
            diceContainer.id = 'dice-container-overlay';
            diceContainer.style.cssText = `
                position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
                background: white; padding: 30px; border-radius: 10px;
                box-shadow: 0 4px 20px rgba(0,0,0,0.3); z-index: 2000; text-align: center;
            `;

            const diceWrapper = document.createElement('div');
            diceWrapper.style.cssText = 'display: flex; gap: 20px; justify-content: center; margin-bottom: 20px;';

            const d1Element = document.createElement('div');
            const d2Element = document.createElement('div');
            d1Element.className = 'dice-face'; d2Element.className = 'dice-face';
            d1Element.style.fontSize = '48px'; d2Element.style.fontSize = '48px';

            diceWrapper.appendChild(d1Element);
            diceWrapper.appendChild(d2Element);

            resultText = document.createElement('div');
            resultText.style.cssText = 'font-size: 24px; font-weight: bold; color: #333; margin-top: 15px;';

            diceContainer.appendChild(diceWrapper);
            diceContainer.appendChild(resultText);
            document.body.appendChild(diceContainer);

            this.audio.dice.play().catch(e => console.log(e));

            for (let i = 0; i < 8; i++) {
                await new Promise(resolve => setTimeout(resolve, 50));
                this.setDiceFace(d1Element, Math.floor(Math.random() * 6) + 1);
                this.setDiceFace(d2Element, Math.floor(Math.random() * 6) + 1);
            }

            this.setDiceFace(d1Element, die1);
            this.setDiceFace(d2Element, die2);
            resultText.textContent = `Rolled: ${die1} + ${die2} = ${total}`;

            await new Promise(resolve => setTimeout(resolve, 1000));

            if (reroll1 !== null) {
                if (total === 7) await this.handleRollOfSeven(resultText);

                resultText.textContent = `Reroll triggered! ${die1} + ${die2} = ${total}`;
                resultText.style.color = 'blue';

                await new Promise(resolve => setTimeout(resolve, 200));

                this.audio.dice.play().catch(e => console.log(e));
                for (let i = 0; i < 8; i++) {
                    await new Promise(resolve => setTimeout(resolve, 50));
                    this.setDiceFace(d1Element, Math.floor(Math.random() * 6) + 1);
                    this.setDiceFace(d2Element, Math.floor(Math.random() * 6) + 1);
                }

                this.setDiceFace(d1Element, reroll1);
                this.setDiceFace(d2Element, reroll2);
                resultText.textContent = `Rerolled: ${reroll1} + ${reroll2} = ${rerollTotal}`;
                
                await new Promise(resolve => setTimeout(resolve, 500));
                await this.handleSequenceAbilities([total, rerollTotal], resultText);

            } else {
                if (die1 === die2) await this.handleDoubleRoll(resultText);
                else if (total === 2) await this.handleRollOfTwo(resultText);
                else if (total === 7) await this.handleRollOfSeven(resultText);
            }

            await new Promise(resolve => setTimeout(resolve, 1600));

            // --- NEW: FORCE THE TURN TO END AFTER ROLLING ---
            this.processTurnSwitch();
            if (this.settings.autoFlip) this.flipBoard();
            if (this.network && this.network.isHost) {
                setTimeout(() => { this.network.broadcastState(); }, 500);
            }

        } catch (error) {
            console.error('Error during promotion roll:', error);
            this.setGameStatus('Error rolling dice. Please try again.');
        } finally {
            if (diceContainer && diceContainer.parentNode) {
                diceContainer.remove();
            }
            this.isProcessingRoll = false;
            this.updateUI();
        }
    }
updateRageDisplay() {
        document.getElementById('white-rage').textContent = this.rage.white;
        document.getElementById('black-rage').textContent = this.rage.black;
    }

    triggerRagebaitMeme() {
        const rand = Math.random() < 0.5 ? 1 : 2;
        this.audio[`ragebait${rand}`].play().catch(e => console.log(e));
        
        const img = document.createElement('img');
        img.src = `images/misc/ragebait${rand}.png`;
        img.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            z-index: 6000; pointer-events: none; opacity: 1; transition: opacity 2s ease-out;
            width: 600px; border-radius: 15px; /* <--- CHANGED TO 600px */
        `;
        document.body.appendChild(img);
        
        setTimeout(() => { img.style.opacity = '0'; }, 1000);
        setTimeout(() => { img.remove(); }, 3000);
    }

    async placeWall() { return this._universalPlacement(Wall, `background: #e0e0e0; color: #3e2723; border: 5px solid #8d6e63; box-shadow: 5px 5px 0px #5d4037; font-family: 'Arial Black', sans-serif;`, `🧱 BUILD THE WALL 🧱`, `Click an empty square to construct a permanent wall.`); }
    // --- Add the bypass lock inside showIRSPromotionDialog ---
    async showIRSPromotionDialog() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (coords) => {
                    this.board.setPiece(coords, new IRSAgent('black'));
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #1b5e20; color: #e8f5e9; padding: 30px; border-radius: 0px; border: 6px double #c8e6c9; font-family: 'Courier New', monospace; box-shadow: 10px 10px 0 rgba(0,0,0,0.5); z-index: 3000; text-align: center;`;
            
            const rooks = [];
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const p = this.board.getPiece({x,y});
                    if (p && p.type === PIECE_TYPES.ROOK && p.color === this.currentTurn) rooks.push({x,y});
                }
            }

            if (rooks.length === 0) {
                dialog.innerHTML = `<h3>No Rooks available to audit!</h3>`;
                document.body.appendChild(dialog);
                setTimeout(() => { dialog.remove(); resolve(); }, 2000); return;
            }

            dialog.innerHTML = `<h2 style="margin: 0 0 15px 0;">💼 IRS AUDIT 💼</h2><p style="margin-bottom: 20px;">Select a Rook to promote to IRS Agent:</p>`;
            const container = document.createElement('div');
            rooks.forEach(pos => {
                const btn = document.createElement('button');
                btn.textContent = `${String.fromCharCode(97+pos.x)}${8-pos.y}`;
                btn.style.cssText = "padding: 10px 20px; margin: 5px; cursor: pointer; background: #e8f5e9; color: #1b5e20; border: 2px solid #2e7d32; font-size: 16px; font-weight: bold;";
                btn.onclick = () => {
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: pos });
                    else { this.board.setPiece(pos, new IRSAgent(this.currentTurn)); this.updateUI(); }
                    dialog.remove(); resolve();
                };
                container.appendChild(btn);
            });
            dialog.appendChild(container); document.body.appendChild(dialog);
        });
    }

    async placeWaifu() { return this._universalPlacement(Waifu, `background: #ffebee; color: #c51162; border: 4px solid #f50057; border-radius: 20px; box-shadow: 0 0 30px rgba(245, 0, 87, 0.6); font-family: 'Trebuchet MS', sans-serif;`, `💖 CHOOSE YOUR WAIFU 💖`, `Place her to trap adjacent enemy pieces with love!`); }

    async placeSaulGoodman() { return this._universalPlacement(SaulGoodman, `background: #ffeb3b; color: #b71c1c; border: 5px double #b71c1c; font-family: 'Times New Roman', serif; text-transform: uppercase; box-shadow: 5px 5px 0px #b71c1c;`, `⚖️ BETTER CALL SAUL ⚖️`, `Place him to establish a massive Legal Liability Zone.`); }
    toggleSellMode() {
        if (!this.isLocalPlayersTurn()) return; // <-- ADD THIS
        this.sellModeActive = !this.sellModeActive;
        this.setGameStatus(this.sellModeActive ? "Sell Mode ACTIVE. Click your piece to sell." : "");
        
        if (!this.sellModeActive) this.cleanupDebugEventListeners(); // Reuse your highlight cleanup
    }

    // Call this inside your handleSquareClick(position) method at the very top:
    /*
        if (this.sellModeActive) {
            this.handleSellClick(position);
            return;
        }
    */

        handleSellClick(position) {
        const piece = this.board.getPiece(position);
        if (!piece || piece.color !== this.currentTurn) return;
        if (piece.type === PIECE_TYPES.PAWN) {
            this.setGameStatus("Cannot sell pawns!");
            return;
        }

        const sellValues = {
            [PIECE_TYPES.BISHOP]: 1, [PIECE_TYPES.ROOK]: 1, [PIECE_TYPES.KNIGHT]: 1, [PIECE_TYPES.KING]: 1, [PIECE_TYPES.WALL]: 1,
            [PIECE_TYPES.QUEEN]: 2, [PIECE_TYPES.MUSKETEER]: 2, [PIECE_TYPES.MEXICAN]: 2, [PIECE_TYPES.HOMELESS_MAN]: 2, 
            [PIECE_TYPES.BABY]: 2, [PIECE_TYPES.LA_CUCARACHA]: 2, [PIECE_TYPES.FREDDY_FAZBEAR]: 2, 
            [PIECE_TYPES.IRS_AGENT]: 2, [PIECE_TYPES.WAIFU]: 2, [PIECE_TYPES.SAUL_GOODMAN]: 2, [PIECE_TYPES.IMPOSTOR]: 2,
            [PIECE_TYPES.MEGA_KNIGHT]: 3, [PIECE_TYPES.ROYAL_GHOST]: 3
        };

        const value = sellValues[piece.type] || 0;
        
        if (confirm(`Sell ${piece.type} for ${value} rage?`)) {
            // --- MULTIPLAYER GUEST ROUTING ---
            if (this.network && !this.network.isHost) {
                this.network.sendAction('SELL_PIECE', { position, value });
                this.toggleSellMode();
                return;
            }

            // --- NORMAL / HOST LOGIC ---
            this.board.setPiece(position, null);
            this.rage[this.currentTurn] += value;
            this.updateRageDisplay();
            this.updateUI();
            this.toggleSellMode();

            if (this.network && this.network.isHost) {
                this.network.broadcastState();
            }
        }
    }

    // ==========================================
    // 🛒 THE SHOP 🛒
    // ==========================================

    openShop() {
        if (!this.isLocalPlayersTurn()) return; // <-- ADD THIS
        if (document.getElementById('shop-visual-overlay')) return;

        const dialog = document.createElement('div');
        dialog.id = "shop-visual-overlay";
        dialog.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            background: #1a1a1a; color: #fff; padding: 30px; border-radius: 15px;
            box-shadow: 0 0 40px #2196F3; z-index: 5000; text-align: center;
            font-family: Arial, sans-serif; width: 600px; border: 4px solid #2196F3;
            max-height: 85vh; overflow-y: auto;
        `;

        dialog.innerHTML = `
            <h2 style="color: #64B5F6; margin-bottom: 5px; text-shadow: 0 0 10px #2196F3;">🛒 BLACK MARKET 🛒</h2>
            <div style="margin-bottom: 20px; color: #aaa; font-size: 16px;">
                Your Rage: <span style="color: #ff4444; font-weight: bold; font-size: 20px;">${this.rage[this.currentTurn]}</span>
            </div>
            
            <div style="display: flex; flex-wrap: wrap; justify-content: center; gap: 15px;">
                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-mega-knight.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Mega Knight</h4>
                    <button class="buy-btn" data-item="1" data-cost="15" style="width: 100%; padding: 8px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (15) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>
                
                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/misc/lebronjames.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">LeBron</h4>
                    <button class="buy-btn" data-item="2" data-cost="15" style="width: 100%; padding: 8px; background: #9C27B0; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (15) <br><span style="font-size:10px">(Inventory)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/misc/nuke.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Nuke</h4>
                    <button class="buy-btn" data-item="3" data-cost="15" style="width: 100%; padding: 8px; background: #FF5722; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (15) <br><span style="font-size:10px">(Inventory)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-baby.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">The Baby</h4>
                    <button class="buy-btn" data-item="4" data-cost="10" style="width: 100%; padding: 8px; background: #FF69B4; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (10) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-queen.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Queen</h4>
                    <button class="buy-btn" data-item="5" data-cost="8" style="width: 100%; padding: 8px; background: #E91E63; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (8) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-wall.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Wall</h4>
                    <button class="buy-btn" data-item="6" data-cost="4" style="width: 100%; padding: 8px; background: #9E9E9E; color: black; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (4) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-saul-goodman.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Saul Goodman</h4>
                    <button class="buy-btn" data-item="7" data-cost="10" style="width: 100%; padding: 8px; background: #FBC02D; color: black; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (10) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>

                <div style="background: #333; padding: 15px; border-radius: 10px; width: 28%; border: 2px solid #555;">
                    <img src="images/pieces/${this.currentTurn}-waifu.png" style="width: 60px; height: 60px; object-fit: contain; margin-bottom: 10px;">
                    <h4 style="margin: 0 0 10px 0; color: #fff; font-size: 14px;">Waifu</h4>
                    <button class="buy-btn" data-item="8" data-cost="12" style="width: 100%; padding: 8px; background: #FF4081; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Buy (12) <br><span style="font-size:10px">(Place Now)</span></button>
                </div>
            </div>
            
            <div id="shop-msg" style="height: 20px; color: #4CAF50; font-weight: bold; margin-top: 15px;"></div>
            <button id="close-shop" style="margin-top: 15px; padding: 10px 30px; background: #666; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px;">Leave Shop</button>
        `;

        document.body.appendChild(dialog);
        document.getElementById('close-shop').onclick = () => dialog.remove();

        // Handle Purchases
        dialog.querySelectorAll('.buy-btn').forEach(btn => {
            btn.onclick = (e) => {
                const item = e.target.closest('button').dataset.item;
                const cost = parseInt(e.target.closest('button').dataset.cost);

                // --- MULTIPLAYER SHOP ROUTING ---
                
                // --------------------------------
                // FIX: Check Baby placement strictly BEFORE deducting rage
                if (item === "4") {
                    let hasValidSpot = false;
                    for (let y = 0; y < 8; y++) {
                        for (let x = 0; x < 8; x++) {
                            const p = this.board.getPiece({x, y});
                            if (p && p.type === PIECE_TYPES.QUEEN && p.color === this.currentTurn) {
                                // check neighbors
                                for (let dy = -1; dy <= 1; dy++) {
                                    for (let dx = -1; dx <= 1; dx++) {
                                        if (dx === 0 && dy === 0) continue;
                                        const target = {x: x + dx, y: y + dy};
                                        if (this.board.isValidPosition(target) && !this.board.getPiece(target)) {
                                            hasValidSpot = true;
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (!hasValidSpot) {
                        document.getElementById('shop-msg').style.color = '#ff4444';
                        document.getElementById('shop-msg').textContent = "Need an empty space next to a Queen!";
                        return; // Halt purchase completely
                    }
                }

                if (this.rage[this.currentTurn] < cost) {
                    document.getElementById('shop-msg').style.color = '#ff4444';
                    document.getElementById('shop-msg').textContent = "Not enough Rage!";
                    return;
                }
                
                // Process Purchase
                this.rage[this.currentTurn] -= cost;
                this.updateRageDisplay();
                this.audio.purchase.play().catch(err => console.log(err));

                if (this.network && !this.network.isHost) {
                    this.network.sendAction('SYNC_SHOP_PURCHASE', { item: item, cost: cost });
                }

                document.getElementById('shop-msg').style.color = '#4CAF50';
                
                if (item === "1") {
                    this.hasMegaKnight[this.currentTurn] = true;
                    document.getElementById('shop-msg').textContent = "Mega Knight Purchased!";
                    dialog.remove();
                    this.showMegaKnightPlacementDialog(this.currentTurn);
                } else if (item === "2") {
                    this.lebronCount[this.currentTurn]++;
                    document.getElementById('shop-msg').textContent = "LeBron added to inventory!";
                } else if (item === "3") {
                    this.nukeCount[this.currentTurn]++;
                    document.getElementById('shop-msg').textContent = "Nuke added to inventory!";
                } else if (item === "4") {
                    document.getElementById('shop-msg').textContent = "The Baby Purchased!";
                    dialog.remove();
                    this.placeTheBaby(); 
                } else if (item === "5") {
                    document.getElementById('shop-msg').textContent = "Queen Purchased!";
                    dialog.remove();
                    this.placeQueen();
                } else if (item === "6") {
                    document.getElementById('shop-msg').textContent = "Wall Purchased!";
                    dialog.remove();
                    this.placeWall();
                } else if (item === "7") {
                    document.getElementById('shop-msg').textContent = "Saul Goodman Hired!";
                    dialog.remove();
                    this.placeSaulGoodman();
                } else if (item === "8") {
                    document.getElementById('shop-msg').textContent = "Waifu Purchased!";
                    dialog.remove();
                    this.placeWaifu();
                }

                // Update UI Rage text
                if (dialog.querySelector('span')) {
                    dialog.querySelector('span').textContent = this.rage[this.currentTurn];
                }
            };
        });
    }

    // ==========================================
    // 🕹️ ARCADE SYSTEM START 🕹️
    // ==========================================
    async openArcade() {
        const opponentColor = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
        const opponentName = opponentColor.charAt(0).toUpperCase() + opponentColor.slice(1);
        let accepted = false;

        if (this.network && this.network.connection) {
            // Prevent playing out of turn
            if (this.currentTurn === 'black' && this.network.isHost) return;
            if (this.currentTurn === 'white' && !this.network.isHost) return;

            // Show a waiting screen to the player who clicked "Enter"
            const waitDialog = document.createElement('div');
            waitDialog.id = 'casino-wait-dialog';
            waitDialog.style.cssText = `
                position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
                background: #222; color: #fff; padding: 30px; border-radius: 15px;
                box-shadow: 0 0 40px #9C27B0; z-index: 6000; text-align: center; border: 4px solid #9C27B0;
            `;
            waitDialog.innerHTML = `<h2 style="color: #E1BEE7;">Waiting for ${opponentName} to accept...</h2>`;
            document.body.appendChild(waitDialog);

            // Ask the opponent over the network
            accepted = await new Promise((resolve) => {
                this.network.pendingCasinoResolve = resolve;
                if (this.network.isHost) this.network.sendHostAction('REQUEST_CASINO');
                else this.network.sendAction('REQUEST_CASINO');
            });
            waitDialog.remove();
        } else {
            // Local play popup
            accepted = await new Promise(resolve => {
                const dialog = document.createElement('div');
                dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #222; color: #fff; padding: 30px; border-radius: 15px; box-shadow: 0 0 40px #9C27B0; z-index: 6000; text-align: center; font-family: Arial, sans-serif; width: 400px; border: 4px solid #9C27B0;`;
                dialog.innerHTML = `
                    <h2 style="color: #E1BEE7; margin-bottom: 15px;">🕹️ CASINO INVITE 🕹️</h2>
                    <p style="font-size: 18px; margin-bottom: 25px;"><b>${opponentName}</b>, your opponent wants to visit the Casino.<br><br>Do you accept so you can BOTH play?</p>
                    <div style="display: flex; justify-content: center; gap: 20px;">
                        <button id="arc-accept" style="padding: 12px 24px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Accept</button>
                        <button id="arc-deny" style="padding: 12px 24px; background: #f44336; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 16px;">Deny</button>
                    </div>`;
                document.body.appendChild(dialog);
                document.getElementById('arc-accept').onclick = () => { dialog.remove(); resolve(true); };
                document.getElementById('arc-deny').onclick = () => { dialog.remove(); resolve(false); };
            });
        }

        if (!accepted) {
            if (this.pieceBar[this.currentTurn] >= 1) {
                const force = await new Promise(resolve => {
                    const fDialog = document.createElement('div');
                    fDialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #222; color: #fff; padding: 30px; border-radius: 15px; box-shadow: 0 0 40px #ff4444; z-index: 6000; text-align: center; font-family: Arial, sans-serif; width: 400px; border: 4px solid #ff4444;`;
                    fDialog.innerHTML = `
                        <h2 style="color: #ff4444; margin-bottom: 15px;">⚠️ DENIED ⚠️</h2>
                        <p style="font-size: 16px; margin-bottom: 25px;">They refused! Sacrifice 1 piece from your Piece Bar to <b>FORCE</b> the Casino open for BOTH of you?</p>
                        <div style="display: flex; justify-content: center; gap: 20px;">
                            <button id="arc-force" style="padding: 10px 20px; background: #ff4444; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Force Open</button>
                            <button id="arc-cancel" style="padding: 10px 20px; background: #666; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Nevermind</button>
                        </div>`;
                    document.body.appendChild(fDialog);
                    document.getElementById('arc-force').onclick = () => { fDialog.remove(); resolve(true); };
                    document.getElementById('arc-cancel').onclick = () => { fDialog.remove(); resolve(false); };
                });

                if (force) {
                    this.pieceBar[this.currentTurn]--;
                    if (this.pieceBar[opponentColor] < 8) this.pieceBar[opponentColor]++;
                    this.updatePieceBar();
                    accepted = true;
                    if (this.network && this.network.connection) {
                        if (this.network.isHost) this.network.sendHostAction('CASINO_FORCED');
                        else this.network.sendAction('CASINO_FORCED');
                    }
                } else {
                    return;
                }
            } else {
                this.setGameStatus(`Denied! You need at least 1 Piece in the bar to Force entry.`);
                return;
            }
        } else {
            if (this.network && this.network.connection) {
                if (this.network.isHost) this.network.sendHostAction('OPEN_CASINO_HUB');
                else this.network.sendAction('OPEN_CASINO_HUB');
            }
        }
        

        if (accepted) {
            // Add this right before this.showArcadeHub() in openArcade()
this.isCasinoInitiator = true; 
this.showArcadeHub();

// Also make sure to reset it when they leave the casino!
// Inside showArcadeHub() close button logic:
document.getElementById('close-arcade').onclick = () => {
    this.isCasinoInitiator = false; // Reset it
    dialog.remove();
    this.updateUI();
};
            this.showArcadeHub();
        }
    }

    showArcadeHub() {
        if (document.getElementById('arcade-visual-overlay')) {
            document.getElementById('arcade-visual-overlay').remove();
        }

        const dialog = document.createElement('div');
        dialog.id = "arcade-visual-overlay";
        dialog.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            background: #222; color: #fff; padding: 30px; border-radius: 15px;
            box-shadow: 0 0 40px #9C27B0; z-index: 5000; text-align: center;
            font-family: Arial, sans-serif; width: 450px; border: 4px solid #9C27B0;
        `;

        dialog.innerHTML = `
            <h2 style="color: #E1BEE7; margin-bottom: 15px; text-shadow: 0 0 10px #9C27B0;">🕹️ THE CASINO 🕹️</h2>
            <div style="margin-bottom: 25px; color: #ccc;">Select a game to enter its lobby:</div>
            <div style="display: flex; flex-direction: column; gap: 15px;">
                <button id="hub-blackjack" style="padding: 15px; background: #E91E63; color: white; border:none; border-radius: 8px; cursor: pointer; font-size: 18px; font-weight:bold; transition: 0.2s; box-shadow: 0 4px 0 #880E4F;">🃏 Blackjack</button>
                <button id="hub-roulette" style="padding: 15px; background: #FF9800; color: white; border:none; border-radius: 8px; cursor: pointer; font-size: 18px; font-weight:bold; transition: 0.2s; box-shadow: 0 4px 0 #E65100;">🎡 Triple-Zero Roulette</button>
                <button id="hub-horse" style="padding: 15px; background: #4CAF50; color: white; border:none; border-radius: 8px; cursor: pointer; font-size: 18px; font-weight:bold; transition: 0.2s; box-shadow: 0 4px 0 #1B5E20;">🐎 Horse Racing</button>
            </div>
            <button id="close-arcade" style="margin-top: 30px; padding: 10px 20px; background: #666; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px;">Leave Casino</button>
        `;
        document.body.appendChild(dialog);

        const btnBJ = document.getElementById('hub-blackjack');
        const btnRL = document.getElementById('hub-roulette');
        const btnHR = document.getElementById('hub-horse');

        // --- ONLINE MULTIPLAYER LOCK ---
        if (this.network && this.network.connection && !this.isCasinoInitiator) {
            [btnBJ, btnRL, btnHR].forEach(btn => {
                btn.disabled = true;
                btn.style.opacity = "0.5";
                btn.textContent = "Waiting for Opponent...";
            });
        } else {
            // Add hover effects dynamically
            ['hub-blackjack', 'hub-roulette', 'hub-horse'].forEach(id => {
                const btn = document.getElementById(id);
                btn.onmouseover = () => btn.style.transform = 'translateY(-2px)';
                btn.onmouseout = () => btn.style.transform = 'translateY(0)';
                btn.onmousedown = () => btn.style.transform = 'translateY(4px)';
            });

            btnBJ.onclick = () => {
                if (this.network && this.network.connection) {
                    if (this.network.isHost) this.network.sendHostAction('START_MINIGAME', 'blackjack');
                    else this.network.sendAction('START_MINIGAME', 'blackjack');
                }
                this.openBlackjackLobby();
            };
            btnRL.onclick = () => {
                if (this.network && this.network.connection) {
                    if (this.network.isHost) this.network.sendHostAction('START_MINIGAME', 'roulette');
                    else this.network.sendAction('START_MINIGAME', 'roulette');
                }
                this.openRouletteLobby();
            };
            btnHR.onclick = () => {
                if (this.network && this.network.connection) {
                    if (this.network.isHost) this.network.sendHostAction('START_MINIGAME', 'horse');
                    else this.network.sendAction('START_MINIGAME', 'horse');
                }
                this.openHorseLobby();
            };
        }

        document.getElementById('close-arcade').onclick = () => {
            dialog.remove();
            this.updateUI();
        };
    }

    // ==========================================
    // 🃏 BLACKJACK
    // ==========================================
    openBlackjackLobby() {
        const dialog = document.getElementById('arcade-visual-overlay');
        dialog.innerHTML = `
            <h2 style="color: #E91E63; text-shadow: 0 0 10px #E91E63;">🃏 BLACKJACK 🃏</h2>
            <p style="color: #aaa; font-size: 14px;">Max bet: 4 Rage. Pays 2x. Double Down allowed.</p>
            <div style="display: flex; justify-content: space-around; background: #333; padding: 20px; border-radius: 10px; margin-bottom: 20px; border: 2px solid #555;">
                <div>
                    <div style="color: white; margin-bottom: 8px; font-weight: bold;">White (Rage: ${this.rage.white})</div>
                    <label style="color:#aaa; font-size: 12px;">Bet:</label>
                    <input type="number" id="bj-w-bet" min="0" max="4" value="0" style="width: 50px; text-align: center; font-weight: bold; padding: 5px; border-radius: 4px; border: 1px solid #ccc;">
                </div>
                <div>
                    <div style="color: white; margin-bottom: 8px; font-weight: bold;">Black (Rage: ${this.rage.black})</div>
                    <label style="color:#aaa; font-size: 12px;">Bet:</label>
                    <input type="number" id="bj-b-bet" min="0" max="4" value="0" style="width: 50px; text-align: center; font-weight: bold; padding: 5px; border-radius: 4px; border: 1px solid #ccc;">
                </div>
            </div>
            <div id="bj-error" style="color: #ff4444; font-size: 14px; min-height: 20px; margin-bottom: 15px; font-weight: bold;"></div>
            <button id="start-bj" style="padding: 12px 24px; background: #E91E63; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight:bold; font-size: 16px;">Deal Cards</button>
            <button id="back-hub" style="padding: 12px 24px; background: #666; color: white; border:none; border-radius: 5px; cursor:pointer; margin-left: 10px; font-size: 16px;">Back</button>
        `;

        document.getElementById('back-hub').onclick = () => this.showArcadeHub();

        // --- MULTIPLAYER CASINO UI SYNC ---
        if (this.network && this.network.connection) {
            if (this.network.isHost) {
                document.getElementById('bj-b-bet').disabled = true;

                const syncBetToGuest = () => {
                    this.network.sendHostAction('UPDATE_BLACKJACK_BET', { bet: document.getElementById('bj-w-bet').value });
                };
                document.getElementById('bj-w-bet').addEventListener('input', syncBetToGuest);
            } else {
                document.getElementById('bj-w-bet').disabled = true;
                document.getElementById('start-bj').style.display = 'none';
                document.getElementById('bj-error').textContent = "Lock in your bet. Waiting for Host to deal...";
                document.getElementById('bj-error').style.color = "#4CAF50";

                const syncBetToHost = () => {
                    this.network.sendAction('UPDATE_BLACKJACK_BET', { bet: document.getElementById('bj-b-bet').value });
                };
                document.getElementById('bj-b-bet').addEventListener('input', syncBetToHost);
            }
        }
        // ----------------------------------

        document.getElementById('start-bj').onclick = () => {
            let wBet = parseInt(document.getElementById('bj-w-bet').value) || 0;
            let bBet = parseInt(document.getElementById('bj-b-bet').value) || 0;
            
            if (wBet > 4 || bBet > 4) return document.getElementById('bj-error').textContent = "Max bet is 4!";
            if (wBet > this.rage.white || bBet > this.rage.black) return document.getElementById('bj-error').textContent = "Insufficient rage!";
            
            if (wBet > 0) this.rage.white -= wBet;
            if (bBet > 0) this.rage.black -= bBet;
            this.updateRageDisplay();
            
            this.playInteractiveBlackjack(wBet, bBet);
        };
    }

    getCard() {
        const suits = ['♠', '♥', '♦', '♣'];
        const values = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
        const suit = suits[Math.floor(Math.random()*suits.length)];
        const val = values[Math.floor(Math.random()*values.length)];
        const color = (suit === '♥' || suit === '♦') ? 'red' : 'black';
        return { val, suit, color };
    }

    getHandValue(hand) {
        let sum = 0, aces = 0;
        hand.forEach(c => {
            if(c.val === 'A') { aces++; sum += 11; }
            else if(['J','Q','K'].includes(c.val)) sum += 10;
            else sum += parseInt(c.val);
        });
        while(sum > 21 && aces > 0) { sum -= 10; aces--; }
        return sum;
    }
    isSoftHand(hand) {
        let sum = 0, aces = 0;
        hand.forEach(c => {
            if(c.val === 'A') { aces++; sum += 11; }
            else if(['J','Q','K'].includes(c.val)) sum += 10;
            else sum += parseInt(c.val);
        });
        // If we haven't busted and we have an ace acting as an 11, it's a soft hand
        return sum <= 21 && aces > 0;
    }

    renderHandHTML(hand) {
        return hand.map(c => `<span style="display:inline-block; background:white; color:${c.color}; padding: 5px 10px; border-radius: 4px; border: 1px solid #ccc; margin: 0 2px; font-weight: bold;">${c.val}${c.suit}</span>`).join('');
    }

    async playBlackjackTurn(playerColor, bet, initialHand, dialog) {
        return new Promise(resolve => {
            let hand = [...initialHand];
            
            const renderTurn = () => {
                const val = this.getHandValue(hand);
                dialog.innerHTML = `
                    <h3 style="color:${playerColor === 'white' ? '#fff' : '#aaa'};">${playerColor.toUpperCase()}'S TURN</h3>
                    <div style="color: #ccc; margin-bottom: 15px;">Current Bet: ${bet} Rage</div>
                    
                    <div style="font-size: 24px; margin: 20px 0; padding: 15px; background: #333; border-radius: 8px;">
                        ${this.renderHandHTML(hand)} 
                        <div style="font-size: 16px; color: #aaa; margin-top: 10px;">Total: ${val}</div>
                    </div>
                `;
                // --- MULTIPLAYER BLACKJACK SYNC (ACTIVE TURN) ---
        if (this.network && this.network.isHost) {
            let handVal = this.getHandValue(hand);
            this.network.sendHostAction('SYNC_BLACKJACK_UI', {
                isComplete: false,
                playerColor: color,
                bet: bet,
                hand: hand,
                val: handVal,
                isBust: handVal > 21,
                // Check if Double Down is legally allowed right now
                canDouble: hand.length === 2 && (handVal >= 9 && handVal <= 11)
            });
        }
        // ------------------------------------------------

                if (val > 21) {
                    dialog.innerHTML += `<div style="color: #ff4444; font-size: 24px; font-weight: bold; margin-top: 15px; animation: shake 0.5s;">BUST!</div>`;
                    // --- MULTIPLAYER BLACKJACK SYNC (BUST) ---
            if (this.network && this.network.isHost) {
                this.network.sendHostAction('SYNC_BLACKJACK_UI', {
                    isComplete: false,
                    playerColor: playerColor,
                    bet: bet,
                    hand: hand,
                    val: this.calculateHand(hand),
                    isBust: true,
                    canDouble: false
                });
            }
            // -----------------------------------------
                    setTimeout(() => resolve({bet, hand, val}), 1500);
                    return;
                }

                const btnDiv = document.createElement('div');
                btnDiv.style.cssText = "display: flex; gap: 10px; justify-content: center; margin-top: 20px;";
                btnDiv.innerHTML = `
                    <button id="bj-hit" style="padding: 10px 20px; background: #2196F3; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Hit</button>
                    <button id="bj-stand" style="padding: 10px 20px; background: #4CAF50; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Stand</button>
                `;
                
                // Double Down allowed only on first 2 cards, IF they have enough rage to match the bet
// NEW: Only allow Double Down on 9, 10, or 11
                const handVal = this.getHandValue(hand);
                if (hand.length === 2 && this.rage[playerColor] >= bet && (handVal >= 9 && handVal <= 11)) {                    btnDiv.innerHTML += `<button id="bj-double" style="padding: 10px 20px; background: #FF9800; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Double Down</button>`;
                }
                
                dialog.appendChild(btnDiv);

                document.getElementById('bj-hit').onclick = () => { 
                    this.audio.card.currentTime = 0;
                    this.audio.card.play().catch(e => console.log(e));
                    hand.push(this.getCard()); 
                    renderTurn(); 
                };
                document.getElementById('bj-stand').onclick = () => resolve({bet, hand, val});
                
                const dbBtn = document.getElementById('bj-double');
                if (dbBtn) {
                    dbBtn.onclick = () => {
                        this.rage[playerColor] -= bet; // Deduct the extra bet
                        this.updateRageDisplay();
                        bet *= 2; // Double the active bet
                        
                        this.audio.card.currentTime = 0;
                        this.audio.card.play().catch(e => console.log(e));
                        hand.push(this.getCard()); // Deal exactly one more card
                        
                        const finalVal = this.getHandValue(hand);
                        dialog.innerHTML = `
                            <h3 style="color:${playerColor === 'white' ? '#fff' : '#aaa'};">${playerColor.toUpperCase()} DOUBLED DOWN!</h3>
                            <div style="color: #FF9800; margin-bottom: 15px; font-weight: bold;">New Bet: ${bet} Rage</div>
                            <div style="font-size: 24px; margin: 20px 0; padding: 15px; background: #333; border-radius: 8px;">
                                ${this.renderHandHTML(hand)} 
                                <div style="font-size: 16px; color: #aaa; margin-top: 10px;">Total: ${finalVal}</div>
                            </div>
                        `;
                        
                        if (finalVal > 21) {
                            dialog.innerHTML += `<div style="color: #ff4444; font-size: 24px; font-weight: bold; margin-top: 15px; animation: shake 0.5s;">BUST!</div>`;
                        }
                        // --- MULTIPLAYER BLACKJACK SYNC (FINAL RESULTS) ---
        if (this.network && this.network.isHost) {
            this.network.sendHostAction('SYNC_BLACKJACK_UI', {
                isComplete: true,
                html: dialog.innerHTML // We literally just scrape the Host's HTML and send it!
            });
        }
        // --------------------------------------------------
                        setTimeout(() => resolve({bet, hand, val: finalVal}), 1800);
                    };
                }
            };
            renderTurn();
        });
    }

    async playInteractiveBlackjack(wBet, bBet) {
        const dialog = document.getElementById('arcade-visual-overlay');
        let dHand = [this.getCard(), this.getCard()];
        let wHand = [this.getCard(), this.getCard()];
        let bHand = [this.getCard(), this.getCard()];

        // White's Turn
        let wResult = null;
        if (wBet > 0) wResult = await this.playBlackjackTurn('white', wBet, wHand, dialog);

        // Black's Turn
        let bResult = null;
        if (bBet > 0) bResult = await this.playBlackjackTurn('black', bBet, bHand, dialog);

        // Dealer's turn
        let dVal = this.calculateHand(dHand);
        
        const updateDealerUI = () => {
            dialog.innerHTML = `
                <h3 style="color:#FFC107;">DEALER'S TURN</h3>
                <div style="font-size: 24px; margin: 20px 0; padding: 15px; background: #333; border-radius: 8px;">
                    ${this.renderHandHTML(dHand)}
                    <div style="font-size: 16px; color: #aaa; margin-top: 10px;">Total: ${dVal}</div>
                </div>
            `;

            // --- MULTIPLAYER BLACKJACK SYNC (DEALER STREAMING) ---
            if (this.network && this.network.isHost) {
                this.network.sendHostAction('SYNC_BLACKJACK_UI', {
                    isComplete: false,
                    playerColor: 'dealer', 
                    bet: 0,
                    hand: dHand,
                    val: dVal,
                    isBust: dVal > 21,
                    canDouble: false
                });
            }
            // -----------------------------------------------------
        };

        updateDealerUI(); // Show initial dealer hand

        while (dVal < 17 || (dVal === 17 && this.isSoftHand(dHand))) {
            await new Promise(r => setTimeout(r, 1000));
            dHand.push(this.getCard());
            dVal = this.calculateHand(dHand);
            updateDealerUI(); // Stream each new card drawn!
        }

        if (dVal > 21) {
            dialog.innerHTML += `<div style="color: #ff4444; font-size: 24px; font-weight: bold; margin-top: 15px; animation: shake 0.5s;">DEALER BUSTS!</div>`;
            updateDealerUI(); // Stream the bust
            await new Promise(r => setTimeout(r, 1500));
        } else {
            await new Promise(r => setTimeout(r, 1000));
        }

        // Resolution
        let resText = "<h3 style='border-bottom: 1px solid #555; padding-bottom: 10px;'>RESULTS</h3>";
        
        if (wResult) {
            if (wResult.val > 21) { 
                resText += `<div style="margin: 10px 0;">White: Bust <span style="color:#ff4444">(Lost ${wResult.bet})</span></div>`; 
            } else if (dVal > 21 || wResult.val > dVal) { 
                this.rage.white += (wResult.bet * 2); 
                resText += `<div style="margin: 10px 0;">White: Won <span style="color:#4CAF50">(+${wResult.bet * 2})</span></div>`; 
            } else if (wResult.val === dVal) { 
                this.rage.white += wResult.bet; 
                resText += `<div style="margin: 10px 0;">White: Push <span style="color:#FF9800">(Returned ${wResult.bet})</span></div>`; 
            } else { 
                resText += `<div style="margin: 10px 0;">White: Lost <span style="color:#ff4444">(-${wResult.bet})</span></div>`; 
            }
        }
        
        if (bResult) {
            if (bResult.val > 21) { 
                resText += `<div style="margin: 10px 0;">Black: Bust <span style="color:#ff4444">(Lost ${bResult.bet})</span></div>`; 
            } else if (dVal > 21 || bResult.val > dVal) { 
                this.rage.black += (bResult.bet * 2); 
                resText += `<div style="margin: 10px 0;">Black: Won <span style="color:#4CAF50">(+${bResult.bet * 2})</span></div>`; 
            } else if (bResult.val === dVal) { 
                this.rage.black += bResult.bet; 
                resText += `<div style="margin: 10px 0;">Black: Push <span style="color:#FF9800">(Returned ${bResult.bet})</span></div>`; 
            } else { 
                resText += `<div style="margin: 10px 0;">Black: Lost <span style="color:#ff4444">(-${bResult.bet})</span></div>`; 
            }
        }

        this.updateRageDisplay();
                
dialog.innerHTML = resText + `<button id="leave-casino-res" style="margin-top: 20px; padding: 10px 20px; background: #f44336; color: white; border:none; border-radius: 5px; cursor:pointer; font-size: 16px; font-weight:bold;">Leave Casino</button>`;
        document.getElementById('leave-casino-res').onclick = () => { dialog.remove(); this.updateUI(); };

        
        // Check if everyone who bet lost
        const wLost = wBet > 0 && (!wResult || wResult.val > 21 || (dVal <= 21 && dVal > wResult.val));
        const bLost = bBet > 0 && (!bResult || bResult.val > 21 || (dVal <= 21 && dVal > bResult.val));
        const wWonOrPush = wBet > 0 && wResult && wResult.val <= 21 && (dVal > 21 || wResult.val >= dVal);
        const bWonOrPush = bBet > 0 && bResult && bResult.val <= 21 && (dVal > 21 || bResult.val >= dVal);

        if ((wBet > 0 || bBet > 0) && !wWonOrPush && !bWonOrPush) {
            this.audio.failure.play().catch(e => console.log(e));
        }
    }
    // Renders the exact Blackjack state sent by the Host onto the Guest's screen
    renderGuestBlackjackUI(payload) {
        const dialog = document.getElementById('arcade-visual-overlay');
        if (!dialog) return;

        if (payload.isComplete) {
            // If the game is over, just inject the final HTML the Host sent
            dialog.innerHTML = payload.html;
            const leaveBtn = document.getElementById('leave-casino-res');
            if (leaveBtn) leaveBtn.onclick = () => { dialog.remove(); this.updateUI(); };
            return;
        }

        // Render the active turn
        dialog.innerHTML = `
            <h3 style="color:${payload.playerColor === 'white' ? '#fff' : '#aaa'};">${payload.playerColor.toUpperCase()}'S TURN</h3>
            <div style="color: #ccc; margin-bottom: 15px;">Current Bet: ${payload.bet} Rage</div>
            <div style="font-size: 24px; margin: 20px 0; padding: 15px; background: #333; border-radius: 8px;">
                ${this.renderHandHTML(payload.hand)} 
                <div style="font-size: 16px; color: #aaa; margin-top: 10px;">Total: ${payload.val}</div>
            </div>
        `;

        if (payload.isBust) {
            dialog.innerHTML += `<div style="color: #ff4444; font-size: 24px; font-weight: bold; margin-top: 15px; animation: shake 0.5s;">BUST!</div>`;
            return;
        }

        // Only show actionable buttons if it is the Guest's turn (Black)
        if (payload.playerColor === 'black') {
            const btnDiv = document.createElement('div');
            btnDiv.style.cssText = "display: flex; gap: 10px; justify-content: center; margin-top: 20px;";
            btnDiv.innerHTML = `
                <button id="guest-hit" style="padding: 10px 20px; background: #2196F3; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Hit</button>
                <button id="guest-stand" style="padding: 10px 20px; background: #4CAF50; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Stand</button>
            `;
            if (payload.canDouble) {
                btnDiv.innerHTML += `<button id="guest-double" style="padding: 10px 20px; background: #FF9800; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight: bold;">Double Down</button>`;
            }
            dialog.appendChild(btnDiv);

            // Hook up Guest buttons to send network commands instead of local logic
            document.getElementById('guest-hit').onclick = () => this.network.sendAction('BLACKJACK_COMMAND', { command: 'hit' });
            document.getElementById('guest-stand').onclick = () => this.network.sendAction('BLACKJACK_COMMAND', { command: 'stand' });
            const dblBtn = document.getElementById('guest-double');
            if (dblBtn) dblBtn.onclick = () => this.network.sendAction('BLACKJACK_COMMAND', { command: 'double' });
        }
    }

    // ==========================================
    // 🎡 TRIPLE-ZERO ROULETTE
    // ==========================================
    
    openRouletteLobby() {
        const dialog = document.getElementById('arcade-visual-overlay');
        
        const betOptions = `
            <optgroup label="Basic">
                <option value="red">Red (2x)</option><option value="black">Black (2x)</option>
                <option value="even">Even (2x)</option><option value="odd">Odd (2x)</option>
                <option value="zeroes">Any Zero (10x)</option><option value="single">Single # (30x)</option>
            </optgroup>
            <optgroup label="Dozens (3x)">
                <option value="d1">1 to 12</option>
                <option value="d2">13 to 24</option>
                <option value="d3">25 to 36</option>
            </optgroup>
            <optgroup label="Six Line (6x)">
                <option value="s1">1 to 6</option><option value="s2">7 to 12</option>
                <option value="s3">13 to 18</option><option value="s4">19 to 24</option>
                <option value="s5">25 to 30</option><option value="s6">31 to 36</option>
            </optgroup>
        `;

        dialog.innerHTML = `
            <h2 style="color: #FF9800; text-shadow: 0 0 10px #FF9800;">🎡 TRIPLE ZERO ROULETTE 🎡</h2>
            <p style="color: #aaa; font-size: 14px; margin-bottom: 20px;">Max bet: 2 Rage. Choose your poison.</p>
            
            <div style="background: #333; padding: 15px; border-radius: 10px; margin-bottom: 15px; text-align: left; border: 1px solid #555;">
                <div style="color: white; margin-bottom: 10px; font-weight: bold; border-bottom: 1px solid #555; padding-bottom: 5px;">White (Rage: ${this.rage.white})</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <label>Bet:</label> <input type="number" id="rl-w-bet" min="0" max="2" value="0" style="width: 45px; padding: 4px; text-align: center; border-radius: 4px;">
                    <label>On:</label> <select id="rl-w-type" style="padding: 4px; border-radius: 4px; max-width: 140px;">${betOptions}</select>
                    <input type="number" id="rl-w-num" placeholder="#" min="1" max="36" style="width: 45px; padding: 4px; text-align: center; display: none; border-radius: 4px;">
                </div>
            </div>

            <div style="background: #333; padding: 15px; border-radius: 10px; margin-bottom: 20px; text-align: left; border: 1px solid #555;">
                <div style="color: white; margin-bottom: 10px; font-weight: bold; border-bottom: 1px solid #555; padding-bottom: 5px;">Black (Rage: ${this.rage.black})</div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <label>Bet:</label> <input type="number" id="rl-b-bet" min="0" max="2" value="0" style="width: 45px; padding: 4px; text-align: center; border-radius: 4px;">
                    <label>On:</label> <select id="rl-b-type" style="padding: 4px; border-radius: 4px; max-width: 140px;">${betOptions}</select>
                    <input type="number" id="rl-b-num" placeholder="#" min="1" max="36" style="width: 45px; padding: 4px; text-align: center; display: none; border-radius: 4px;">
                </div>
            </div>

            <div id="rl-error" style="color: #ff4444; font-size: 14px; min-height: 20px; margin-bottom: 15px; font-weight: bold;"></div>
            <button id="start-rl" style="padding: 12px 24px; background: #FF9800; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight:bold; font-size: 16px;">Spin Wheel</button>
            <button id="back-hub" style="padding: 12px 24px; background: #666; color: white; border:none; border-radius: 5px; cursor:pointer; margin-left: 10px; font-size: 16px;">Back</button>
        `;

        document.getElementById('rl-w-type').onchange = (e) => {
            document.getElementById('rl-w-num').style.display = e.target.value === 'single' ? 'inline-block' : 'none';
        };
        document.getElementById('rl-b-type').onchange = (e) => {
            document.getElementById('rl-b-num').style.display = e.target.value === 'single' ? 'inline-block' : 'none';
        };

        document.getElementById('back-hub').onclick = () => this.showArcadeHub();
        
        // --- MULTIPLAYER CASINO UI SYNC ---
        if (this.network && this.network.connection) {
            if (this.network.isHost) {
                document.getElementById('rl-b-bet').disabled = true;
                document.getElementById('rl-b-type').disabled = true;
                document.getElementById('rl-b-num').disabled = true;

                // Live-sync Host bet to Guest
                const syncBetToGuest = () => {
                    this.network.sendHostAction('UPDATE_ROULETTE_BET', {
                        bet: document.getElementById('rl-w-bet').value,
                        type: document.getElementById('rl-w-type').value,
                        num: document.getElementById('rl-w-num').value
                    });
                };
                document.getElementById('rl-w-bet').addEventListener('input', syncBetToGuest);
                document.getElementById('rl-w-type').addEventListener('change', syncBetToGuest);
                document.getElementById('rl-w-num').addEventListener('input', syncBetToGuest);
            } else {
                document.getElementById('rl-w-bet').disabled = true;
                document.getElementById('rl-w-type').disabled = true;
                document.getElementById('rl-w-num').disabled = true;
                document.getElementById('start-rl').style.display = 'none';
                document.getElementById('rl-error').textContent = "Lock in your bet. Waiting for Host to spin...";
                document.getElementById('rl-error').style.color = "#4CAF50";

                // Live-sync Guest bet to Host
                const syncBetToHost = () => {
                    this.network.sendAction('UPDATE_ROULETTE_BET', {
                        bet: document.getElementById('rl-b-bet').value,
                        type: document.getElementById('rl-b-type').value,
                        num: document.getElementById('rl-b-num').value
                    });
                };
                document.getElementById('rl-b-bet').addEventListener('input', syncBetToHost);
                document.getElementById('rl-b-type').addEventListener('change', syncBetToHost);
                document.getElementById('rl-b-num').addEventListener('input', syncBetToHost);
            }
        }

        // ----------------------------------
        document.getElementById('start-rl').onclick = () => {
            let wBet = parseInt(document.getElementById('rl-w-bet').value) || 0;
            let bBet = parseInt(document.getElementById('rl-b-bet').value) || 0;
            let wType = document.getElementById('rl-w-type').value;
            let bType = document.getElementById('rl-b-type').value;
            let wNum = document.getElementById('rl-w-num').value;
            let bNum = document.getElementById('rl-b-num').value;

            if (wBet === 0 && bBet === 0) return document.getElementById('rl-error').textContent = "Place a bet first!";
            if (wBet > 2 || bBet > 2) return document.getElementById('rl-error').textContent = "Max bet is 2!";
            if (wBet > this.rage.white || bBet > this.rage.black) return document.getElementById('rl-error').textContent = "Insufficient rage!";
            if (wBet > 0 && wType === 'single' && (!wNum || wNum < 1 || wNum > 36)) return document.getElementById('rl-error').textContent = "White: Pick a valid number (1-36)!";
            if (bBet > 0 && bType === 'single' && (!bNum || bNum < 1 || bNum > 36)) return document.getElementById('rl-error').textContent = "Black: Pick a valid number (1-36)!";

            if (wBet > 0) this.rage.white -= wBet;
            if (bBet > 0) this.rage.black -= bBet;
            this.updateRageDisplay();

            this.playInteractiveRoulette(wBet, wType, wNum, bBet, bType, bNum);
            
        };
    }

    // Add syncedWinIndex = null to the parameters
    async playInteractiveRoulette(wBet, wType, wNum, bBet, bType, bNum, syncedWinIndex = null) {
        const dialog = document.getElementById('arcade-visual-overlay');
        
        // Exact real-life Triple Zero Roulette Board Sequence
        const wheelOrder = ['0', '28', '9', '26', '30', '11', '7', '20', '32', '17', '5', '22', '34', '15', '3', '24', '36', '13', '1', '00', '27', '10', '25', '29', '12', '8', '19', '31', '18', '6', '21', '33', '16', '4', '23', '35', '14', '2', '000'];
        const redNums = ['1','3','5','7','9','12','14','16','18','19','21','23','25','27','30','32','34','36'];
        const greenNums = ['0', '00', '000'];

        // Build HTML for the wheel
        let wheelHTML = `<div class="roulette-container"><div class="roulette-wheel" id="rl-wheel">`;
        wheelOrder.forEach((num, index) => {
            const angle = index * (360 / 39);
            let colorClass = 'pocket-black';
            if (greenNums.includes(num)) colorClass = 'pocket-green';
            else if (redNums.includes(num)) colorClass = 'pocket-red';
            
            wheelHTML += `<div class="roulette-pocket ${colorClass}" style="transform: rotate(${angle}deg)"><span>${num}</span></div>`;
        });
        wheelHTML += `</div><div class="roulette-ball-container" id="rl-ball-container"><div class="roulette-ball"></div></div></div>`;

        dialog.innerHTML = `
            <h2 style="color: #FF9800; text-shadow: 0 0 10px #FF9800;">🎡 NO MORE BETS! 🎡</h2>
            ${wheelHTML}
            <div id="rl-result-display" style="font-size: 24px; font-weight: bold; margin-top: 15px; min-height: 35px;"></div>
        `;

        // --- NEW: Multi-player Winning Number Logic ---
        // If Host, pick a random number. If Guest, use the number the Host sent us!
        const winIndex = syncedWinIndex !== null ? syncedWinIndex : Math.floor(Math.random() * wheelOrder.length);
        const finalResult = wheelOrder[winIndex];

        // If I am the Host, tell the Guest to start their animation with this exact winning index!
        if (this.network && this.network.isHost && syncedWinIndex === null) {
            this.network.sendHostAction('PLAY_ROULETTE', {
                wBet, wType, wNum, bBet, bType, bNum, winIndex
            });
        }
        // Trigger CSS Animations
        setTimeout(() => {
            // PLAY ROULETTE SOUND
            this.audio.roulette.currentTime = 0;
            this.audio.roulette.play().catch(e => console.log(e));

            const wheel = document.getElementById('rl-wheel');
            const ball = document.getElementById('rl-ball-container');
            
            // Spin wheel clockwise 3 times
            wheel.style.transform = `rotate(1080deg)`;
            
            // Spin ball counter-clockwise 5 times, landing exactly on the winning pocket's angle
            const pocketAngle = winIndex * (360 / 39);
            const ballAngle = -1800 + pocketAngle; 
            ball.style.transform = `rotate(${ballAngle}deg)`;
        }, 50); // slight delay ensures the transition registers

        // Wait 5 seconds for the wheel to slow down and stop
        await new Promise(r => setTimeout(r, 5200));

        // Evaluate Payouts
        const display = document.getElementById('rl-result-display');
        display.innerHTML = `Winning Number: <span style="font-size: 32px; color: ${greenNums.includes(finalResult) ? '#4CAF50' : (redNums.includes(finalResult) ? '#ff4444' : '#fff')}">${finalResult}</span>`;
        display.style.animation = 'pulse 0.5s ease-out';

        const isZero = greenNums.includes(finalResult);
        const resultInt = parseInt(finalResult);
        const isRed = redNums.includes(finalResult);
        const isBlack = !isZero && !isRed;
        const isEven = !isZero && resultInt % 2 === 0;
        const isOdd = !isZero && resultInt % 2 !== 0;

        const evaluate = (bet, type, num) => {
            if (bet === 0) return 0;
            if (isZero) return type === 'zeroes' ? bet * 10 : -bet;
            if (type === 'red' && isRed) return bet * 2;
            if (type === 'black' && isBlack) return bet * 2;
            if (type === 'even' && isEven) return bet * 2;
            if (type === 'odd' && isOdd) return bet * 2;
            if (type === 'single' && num === finalResult) return bet * 30;
            if (type === 'd1' && resultInt >= 1 && resultInt <= 12) return bet * 3;
            if (type === 'd2' && resultInt >= 13 && resultInt <= 24) return bet * 3;
            if (type === 'd3' && resultInt >= 25 && resultInt <= 36) return bet * 3;
            if (type === 's1' && resultInt >= 1 && resultInt <= 6) return bet * 6;
            if (type === 's2' && resultInt >= 7 && resultInt <= 12) return bet * 6;
            if (type === 's3' && resultInt >= 13 && resultInt <= 18) return bet * 6;
            if (type === 's4' && resultInt >= 19 && resultInt <= 24) return bet * 6;
            if (type === 's5' && resultInt >= 25 && resultInt <= 30) return bet * 6;
            if (type === 's6' && resultInt >= 31 && resultInt <= 36) return bet * 6;
            return -bet; 
        };

        const wWin = evaluate(wBet, wType, wNum);
        const bWin = evaluate(bBet, bType, bNum);

        if (wWin > 0) this.rage.white += wWin;
        if (bWin > 0) this.rage.black += bWin;
        this.updateRageDisplay();

        // Did everyone who played lose?
        const someoneGambled = (wBet > 0 || bBet > 0);
        const whiteWon = wBet > 0 && wWin > 0;
        const blackWon = bBet > 0 && bWin > 0;
        if (someoneGambled && !whiteWon && !blackWon) {
            this.audio.failure.play().catch(e => console.log(e));
        }

        let resText = `<h3 style="border-bottom: 1px solid #555; padding-bottom: 10px; margin-top: 10px;">RESULTS</h3>`;
        if(wBet > 0) resText += `<div style="margin: 5px 0;">White: ${wWin > 0 ? `<span style="color:#4CAF50; font-weight:bold;">Won +${wWin}</span>` : `<span style="color:#ff4444">Lost (-${wBet})</span>`}</div>`;
        if(bBet > 0) resText += `<div style="margin: 5px 0;">Black: ${bWin > 0 ? `<span style="color:#4CAF50; font-weight:bold;">Won +${bWin}</span>` : `<span style="color:#ff4444">Lost (-${bBet})</span>`}</div>`;

                dialog.innerHTML += resText + `<button id="leave-casino-res" style="margin-top: 15px; padding: 10px 20px; background: #f44336; color: white; border:none; border-radius: 5px; cursor:pointer; font-size: 16px; font-weight:bold;">Leave Casino</button>`;
        document.getElementById('leave-casino-res').onclick = () => { dialog.remove(); this.updateUI(); };
    }

    // ==========================================
    // 🐎 HORSE RACING
    // ==========================================
    openHorseLobby() {
        const dialog = document.getElementById('arcade-visual-overlay');
        const betOptions = `
            <option value="first">1st Place (6x)</option>
            <option value="top2">Top 2 (3x)</option>
            <option value="top3">Top 3 (2x)</option>
        `;
        const horseOptions = [1,2,3,4,5,6].map(h => `<option value="${h}">Horse ${h}</option>`).join('');

        dialog.innerHTML = `
            <h2 style="color: #4CAF50; text-shadow: 0 0 10px #4CAF50;">🐎 HORSE RACING 🐎</h2>
            <p style="color: #aaa; font-size: 14px; margin-bottom: 20px;">Max bet: 3 Rage. 6 Horses on track.</p>
            
            <div style="background: #333; padding: 15px; border-radius: 10px; margin-bottom: 15px; text-align: left; border: 1px solid #555;">
                <div style="color: white; margin-bottom: 10px; font-weight: bold; border-bottom: 1px solid #555; padding-bottom: 5px;">White (Rage: ${this.rage.white})</div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <label>Bet:</label> <input type="number" id="hr-w-bet" min="0" max="3" value="0" style="width: 45px; padding: 4px; text-align: center; border-radius: 4px;">
                    <label>Type:</label> <select id="hr-w-type" style="padding: 4px; border-radius: 4px;">${betOptions}</select>
                    <label>On:</label> <select id="hr-w-horse" style="padding: 4px; border-radius: 4px;">${horseOptions}</select>
                </div>
            </div>

            <div style="background: #333; padding: 15px; border-radius: 10px; margin-bottom: 20px; text-align: left; border: 1px solid #555;">
                <div style="color: white; margin-bottom: 10px; font-weight: bold; border-bottom: 1px solid #555; padding-bottom: 5px;">Black (Rage: ${this.rage.black})</div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <label>Bet:</label> <input type="number" id="hr-b-bet" min="0" max="3" value="0" style="width: 45px; padding: 4px; text-align: center; border-radius: 4px;">
                    <label>Type:</label> <select id="hr-b-type" style="padding: 4px; border-radius: 4px;">${betOptions}</select>
                    <label>On:</label> <select id="hr-b-horse" style="padding: 4px; border-radius: 4px;">${horseOptions}</select>
                </div>
            </div>
            
            <div id="hr-error" style="color: #ff4444; font-size: 14px; min-height: 20px; margin-bottom: 15px; font-weight: bold;"></div>
            <button id="start-hr" style="padding: 12px 24px; background: #4CAF50; color: white; border:none; border-radius: 5px; cursor:pointer; font-weight:bold; font-size: 16px;">Start Race</button>
            <button id="back-hub" style="padding: 12px 24px; background: #666; color: white; border:none; border-radius: 5px; cursor:pointer; margin-left: 10px; font-size: 16px;">Back</button>
        `;

        document.getElementById('back-hub').onclick = () => this.showArcadeHub();

        // --- MULTIPLAYER CASINO UI SYNC ---
        if (this.network && this.network.connection) {
            if (this.network.isHost) {
                document.getElementById('hr-b-bet').disabled = true;
                document.getElementById('hr-b-type').disabled = true;
                document.getElementById('hr-b-horse').disabled = true;

                const syncBetToGuest = () => {
                    this.network.sendHostAction('UPDATE_HORSE_BET', {
                        bet: document.getElementById('hr-w-bet').value,
                        type: document.getElementById('hr-w-type').value,
                        horse: document.getElementById('hr-w-horse').value
                    });
                };
                document.getElementById('hr-w-bet').addEventListener('input', syncBetToGuest);
                document.getElementById('hr-w-type').addEventListener('change', syncBetToGuest);
                document.getElementById('hr-w-horse').addEventListener('change', syncBetToGuest);
            } else {
                document.getElementById('hr-w-bet').disabled = true;
                document.getElementById('hr-w-type').disabled = true;
                document.getElementById('hr-w-horse').disabled = true;
                document.getElementById('start-hr').style.display = 'none';
                document.getElementById('hr-error').textContent = "Lock in your bet. Waiting for Host to start race...";
                document.getElementById('hr-error').style.color = "#4CAF50";

                const syncBetToHost = () => {
                    this.network.sendAction('UPDATE_HORSE_BET', {
                        bet: document.getElementById('hr-b-bet').value,
                        type: document.getElementById('hr-b-type').value,
                        horse: document.getElementById('hr-b-horse').value
                    });
                };
                document.getElementById('hr-b-bet').addEventListener('input', syncBetToHost);
                document.getElementById('hr-b-type').addEventListener('change', syncBetToHost);
                document.getElementById('hr-b-horse').addEventListener('change', syncBetToHost);
            }
        }
        // ----------------------------------

        document.getElementById('start-hr').onclick = () => {
            let wBet = parseInt(document.getElementById('hr-w-bet').value) || 0;
            let bBet = parseInt(document.getElementById('hr-b-bet').value) || 0;
            
            if (wBet > 3 || bBet > 3) return document.getElementById('hr-error').textContent = "Max bet is 3!";
            if (wBet > this.rage.white || bBet > this.rage.black) return document.getElementById('hr-error').textContent = "Insufficient rage!";
            
            if (wBet > 0) this.rage.white -= wBet;
            if (bBet > 0) this.rage.black -= bBet;
            this.updateRageDisplay();
            
            this.playInteractiveHorseRacing(
                wBet, document.getElementById('hr-w-type').value, parseInt(document.getElementById('hr-w-horse').value),
                bBet, document.getElementById('hr-b-type').value, parseInt(document.getElementById('hr-b-horse').value)
            );
        };
    }

    async playInteractiveHorseRacing(wBet, wType, wHorse, bBet, bType, bHorse, syncedRNG = null) {
        const dialog = document.getElementById('arcade-visual-overlay');
        
        // --- MULTIPLAYER RNG SYNC ---
        const rngPool = syncedRNG !== null ? syncedRNG : Array(1000).fill().map(() => Math.random());
        let rngIndex = 0;

        if (this.network && this.network.isHost && syncedRNG === null) {
            this.network.sendHostAction('PLAY_HORSE_RACE', {
                wBet, wType, wHorse, bBet, bType, bHorse, rngPool
            });
        }
        // ----------------------------
        
        // ... (keep the trackHTML setup code here) ...
        
        let trackHTML = '<div style="background: #444; padding: 15px; border-radius: 8px; text-align: left; margin-bottom: 20px; border: 2px solid #222;">';
        for(let i=1; i<=6; i++) {
            trackHTML += `<div style="border-bottom: 2px dashed #666; padding: 5px 0; display: flex; align-items: center;"><span style="width: 20px; color:#aaa; font-size: 12px;">#${i}</span><span id="horse-${i}" style="display:inline-block; transition: margin-left 0.2s linear; margin-left: 0%; font-size: 20px;">🐎</span></div>`;
        }
        trackHTML += '</div>';

        dialog.innerHTML = `
            <h2 style="color: #4CAF50; margin-bottom: 15px; animation: pulse 1s infinite alternate;">🐎 THE RACE IS ON! 🐎</h2>
            ${trackHTML}
            <div id="hr-result-display" style="font-size: 18px; font-weight: bold; min-height: 40px;"></div>
        `;

        let progress = [0, 0, 0, 0, 0, 0];
        
        // Identify which horses were bet on (subtract 1 to match the 0-5 array index)
        // Identify which horses were bet on (subtract 1 to match the 0-5 array index)
        const betHorses = [];
        if (wBet > 0) betHorses.push(wHorse - 1);
        if (bBet > 0) betHorses.push(bHorse - 1);

        // PLAY SOUND WHEN RACE STARTS
        this.audio.horse.currentTime = 0;
        this.audio.horse.play().catch(e => console.log('Audio error:', e));

        // Race loop animation (Calibrated to ~10 seconds)
        let isRacing = true;
        while (isRacing) {
            await new Promise(r => setTimeout(r, 100)); 
            
            for(let h = 0; h < 6; h++) {
                // --- FIX: USE SYNCED RNG POOL INSTEAD OF MATH.RANDOM ---
                let baseSpeed = (rngPool[rngIndex++] * 0.6) + 0.4;
                let burst = rngPool[rngIndex++] > 0.95 ? 2.0 : 0; 
                
                let moveAmount = baseSpeed + burst;

                if (betHorses.includes(h)) {
                    moveAmount *= 0.993; 
                }
                
                progress[h] += moveAmount; 
                let visualProgress = Math.min(progress[h], 85); 
                document.getElementById(`horse-${h+1}`).style.marginLeft = `${visualProgress}%`;
                
                if (progress[h] >= 85) {
                    isRacing = false; 
                }
            }
        }

        // PLAY SOUND WHEN RACE ENDS
        this.audio.horse.currentTime = 0;
        this.audio.horse.play().catch(e => console.log('Audio error:', e));

        // Finalize race logic
        let results = progress.map((dist, index) => ({ horse: index + 1, dist })).sort((a, b) => b.dist - a.dist);
        let first = results[0].horse;
        let second = results[1].horse;
        let third = results[2].horse;

        // Calculate Payouts
        const evaluate = (bet, type, chosenHorse) => {
            if (bet === 0) return 0;
            if (type === 'first' && chosenHorse === first) return bet * 6;
            if (type === 'top2' && [first, second].includes(chosenHorse)) return bet * 3;
            if (type === 'top3' && [first, second, third].includes(chosenHorse)) return bet * 2;
            return -bet;
        };

        const wWin = evaluate(wBet, wType, wHorse);
        const bWin = evaluate(bBet, bType, bHorse);

        if (wWin > 0) this.rage.white += wWin;
        if (bWin > 0) this.rage.black += bWin;
        this.updateRageDisplay();

        // Print Results
        const display = document.getElementById('hr-result-display');
        display.innerHTML = `
            <div style="background: #333; padding: 10px; border-radius: 8px; margin-bottom: 15px;">
                <span style="color: gold;">🥇 1st: Horse ${first}</span> | 
                <span style="color: silver;">🥈 2nd: Horse ${second}</span> | 
                <span style="color: #cd7f32;">🥉 3rd: Horse ${third}</span>
            </div>
        `;
        
        let resText = "";
        if(wBet > 0) resText += `<div style="margin: 5px 0;">White: ${wWin > 0 ? `<span style="color:#4CAF50; font-weight:bold;">Won +${wWin}</span>` : `<span style="color:#ff4444">Lost (-${wBet})</span>`}</div>`;
        if(bBet > 0) resText += `<div style="margin: 5px 0;">Black: ${bWin > 0 ? `<span style="color:#4CAF50; font-weight:bold;">Won +${bWin}</span>` : `<span style="color:#ff4444">Lost (-${bBet})</span>`}</div>`;

                dialog.innerHTML += resText + `<button id="leave-casino-res" style="margin-top: 20px; padding: 10px 20px; background: #f44336; color: white; border:none; border-radius: 5px; cursor:pointer; font-size: 16px; font-weight:bold;">Leave Casino</button>`;
        document.getElementById('leave-casino-res').onclick = () => { dialog.remove(); this.updateUI(); };

        // Check if everyone who bet lost
        const someoneGambled = (wBet > 0 || bBet > 0);
        const whiteWon = wBet > 0 && wWin > 0;
        const blackWon = bBet > 0 && bWin > 0;
        if (someoneGambled && !whiteWon && !blackWon) {
            this.audio.failure.play().catch(e => console.log(e));
        }
    }

    // ==========================================
    // 🕹️ ARCADE SYSTEM END 🕹️
    // ==========================================

    // Check if position is valid for homeless man (not adjacent to enemy pieces)
    isValidHomelessManPosition(position) {
        const directions = [
            {x: -1, y: -1}, {x: -1, y: 0}, {x: -1, y: 1},
            {x: 0, y: -1}, {x: 0, y: 1},
            {x: 1, y: -1}, {x: 1, y: 0}, {x: 1, y: 1}
        ];

        for (const dir of directions) {
            const checkPos = {x: position.x + dir.x, y: position.y + dir.y};
            if (this.board.isValidPosition(checkPos)) {
                const piece = this.board.getPiece(checkPos);
                if (piece && piece.color !== this.currentTurn) {
                    return false; // Adjacent to enemy piece
                }
            }
        }

        return true; // Valid position
    }

    // Place homeless man on the board
    async placeHomelessMan() { return this._universalPlacement(HomelessMan, `background: #d7ccc8; color: #3e2723; border: 4px dashed #795548; font-family: 'Courier New', monospace; box-shadow: 3px 3px 10px rgba(0,0,0,0.3);`, `⛺ NEED A SQUARE ⛺`, `Place the Homeless Man on an empty square.`); }

    // Place La Cucaracha piece on the board
    async placeLaCucaracha() { return this._universalPlacement(LaCucaracha, `background: #4a148c; color: #e1bee7; border: 4px double #7b1fa2; border-radius: 40px; font-family: 'Arial', sans-serif; box-shadow: 0 0 25px rgba(123, 31, 162, 0.8);`, `🪳 LA CUCARACHA 🪳`, `Spawn the unkillable cockroach!`); }

    // Check if position is valid for La Cucaracha (not adjacent to enemy pieces)
    isValidLaCucarachaPosition(position) {
        const directions = [
            {x: -1, y: -1}, {x: -1, y: 0}, {x: -1, y: 1},
            {x: 0, y: -1}, {x: 0, y: 1},
            {x: 1, y: -1}, {x: 1, y: 0}, {x: 1, y: 1}
        ];

        for (const dir of directions) {
            const checkPos = {x: position.x + dir.x, y: position.y + dir.y};
            if (this.board.isValidPosition(checkPos)) {
                const piece = this.board.getPiece(checkPos);
                if (piece && piece.color !== this.currentTurn) {
                    return false; // Adjacent to enemy piece
                }
            }
        }

        return true; // Valid position
    }

    // Place Mexican piece on the board
    async placeMexican() { return this._universalPlacement(Mexican, `background: linear-gradient(90deg, #4caf50 33%, #ffffff 33%, #ffffff 66%, #f44336 66%); color: #000; border: 4px solid #333; border-radius: 10px; font-family: 'Arial Black', sans-serif; text-shadow: 1px 1px 0 #fff, -1px -1px 0 #fff, 1px -1px 0 #fff, -1px 1px 0 #fff;`, `🌮 VIVA MEXICO! 🌮`, `Place the jumping piece anywhere on the board!`); }

    // Handle consecutive 7s for piece killing
    async handleConsecutiveSevens(resultText) {
        let sevenCount = 1; // Start with 1 since we already rolled a 7

        while (true) {
            const reroll1 = Math.floor(Math.random() * 6) + 1;
            const reroll2 = Math.floor(Math.random() * 6) + 1;
            const rerollTotal = reroll1 + reroll2;

            resultText.textContent = `7 Chain #${sevenCount}: ${reroll1} + ${reroll2} = ${rerollTotal}`;
            resultText.style.color = 'gold';

            await new Promise(resolve => setTimeout(resolve, 1500));

            if (rerollTotal === 7) {
                // Another 7! Allow piece killing
                sevenCount++;
                resultText.textContent = `Another 7! Kill any enemy piece`;
                resultText.style.color = 'gold';

                await this.killEnemyPiece();
            } else {
                // Chain broken
                resultText.textContent = `7 Chain broken at ${rerollTotal}! Killed ${sevenCount - 1} pieces`;
                resultText.style.color = sevenCount > 1 ? 'green' : 'red';
                break;
            }
        }

        // Lose turn
        this.processTurnSwitch();
    }
    // Ki// --- Add the bypass lock inside killEnemyPiece ---
    async killEnemyPiece() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; }
                    this.audio.kill.play().catch(e=>console.log(e));
                    this.board.setPiece(data.coords, null);
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #000; color: #00e676; padding: 25px; border-radius: 5px; border: 2px solid #00e676; font-family: 'Courier New', monospace; box-shadow: inset 0 0 20px #00e676; z-index: 3000; text-align: center; min-width: 300px;`;
            dialog.innerHTML = `<div style="font-size: 24px; font-weight:bold; margin-bottom: 10px;">🎯 ACQUIRE TARGET 🎯</div><div style="font-size: 16px;">Click an enemy piece to eliminate it.</div>`;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            let enemiesFound = false;
            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x), y = parseInt(square.dataset.y);
                const p = this.board.getPiece({x, y});
                if (p && p.color !== this.currentTurn) {
                    enemiesFound = true;
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation(); cleanup();
                        if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        else {
                            this.audio.kill.play().catch(e=>console.log(e));
                            this.board.setPiece({x, y}, null);
                            this.updateUI();
                        }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });

            if (!enemiesFound) {
                dialog.innerHTML = `<div style="font-size: 20px;">No enemies to kill!</div>`;
                setTimeout(() => { 
                    cleanup(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null });
                    resolve(); 
                }, 2000);
            }
        });
    }
    // Show bishop promotion dialog for musketeer
    // --- Add the bypass lock inside showBishopPromotionDialog ---
    async showBishopPromotionDialog() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; }
                    this.board.setPiece(data.coords, new Musketeer('black'));
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: #1a237e; color: #ffd700; padding: 30px; border-radius: 8px; border: 4px solid #ffd700; font-family: 'Georgia', serif; box-shadow: 0 5px 25px rgba(26, 35, 126, 0.8); z-index: 3000; text-align: center;`;
            
            const bishops = [];
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const p = this.board.getPiece({x,y});
                    if (p && p.type === PIECE_TYPES.BISHOP && p.color === this.currentTurn) bishops.push({x,y});
                }
            }

            if (bishops.length === 0) {
                dialog.innerHTML = `<h3>No Bishops to promote!</h3>`;
                document.body.appendChild(dialog);
                setTimeout(() => { 
                    dialog.remove(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null });
                    resolve(); 
                }, 2000); 
                return;
            }

            dialog.innerHTML = `<h2 style="margin: 0 0 15px 0;">⚔️ MUSKETEER PROMOTION ⚔️</h2><p style="margin-bottom: 20px; color: #e8eaf6;">Choose a Bishop to promote:</p>`;
            const container = document.createElement('div');
            bishops.forEach(pos => {
                const btn = document.createElement('button');
                btn.textContent = `${String.fromCharCode(97+pos.x)}${8-pos.y}`;
                btn.style.cssText = "padding: 12px 20px; margin: 5px; cursor: pointer; background: #3949ab; color: #ffd700; border: 2px solid #ffd700; font-size: 16px; font-weight: bold; border-radius: 4px;";
                btn.onclick = () => {
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: pos });
                    else { this.board.setPiece(pos, new Musketeer(this.currentTurn)); this.updateUI(); }
                    dialog.remove(); resolve();
                };
                container.appendChild(btn);
            });
            dialog.appendChild(container); document.body.appendChild(dialog);
        });
    }

    // Handle musketeer column kill effect
    // Handle musketeer column kill effect
    async handleMusketeerKill(position) {
        const musketeerColor = this.board.getPiece(position).color;
        const column = position.x;

        // Find the musketeer square element for animation
        const musketeerSquare = document.querySelector(`[data-x="${position.x}"][data-y="${position.y}"]`);

        // Collect all pieces that will be killed
        const piecesToKill = [];
        let killed = 0;
        const maxKills = 3;

        // Determine direction based on musketeer color
        const direction = musketeerColor === COLORS.WHITE ? -1 : 1; // White moves up, black moves down
        const startY = position.y + direction;

        // Check pieces in front
        // Check pieces in front
        for (let y = startY; killed < maxKills && ((direction === -1 && y >= 0) || (direction === 1 && y < 8)); y += direction) {
            const piece = this.board.getPiece({x: column, y: y});
            if (piece && piece.color !== musketeerColor) {
                
                if (piece.type === PIECE_TYPES.ROYAL_GHOST && !piece.vulnerable) continue; 
                if (piece.type === PIECE_TYPES.WALL) continue; 
                if (this.isLiabilityZone({x: column, y: y}, piece.color)) continue;

                piecesToKill.push({x: column, y: y});
                killed++;
            }
        }

        // Kill all pieces and create musketball animations
        piecesToKill.forEach((targetPos, index) => {
            // Kill the enemy piece
            this.board.setPiece(targetPos, null);

            // Create musketball animation from musketeer to target
            setTimeout(() => {
                this.createMusketballAnimation(position, targetPos);

                // Recoil animation
                if (musketeerSquare) {
                    musketeerSquare.classList.add('recoil');
                    setTimeout(() => {
                        musketeerSquare.classList.remove('recoil');
                        musketeerSquare.classList.add('recoil-back');
                        setTimeout(() => {
                            musketeerSquare.classList.remove('recoil-back');
                        }, 100);
                    }, 100);
                }

                // Play gunshot sound
                this.audio.gunshot.play().catch(e => console.log('Audio play error:', e));
            }, index * 200); // Stagger the animations
        });
    }

    // Create musketball animation from start to target position
    createMusketballAnimation(startPos, targetPos) {
        // Get the board element and square elements
        const boardElement = document.querySelector('.board');
        const squares = document.querySelectorAll('.square');
        
        if (!boardElement) return;

        // Find the start and target squares
        const startSquare = Array.from(squares).find(square => 
            parseInt(square.dataset.x) === startPos.x && parseInt(square.dataset.y) === startPos.y
        );
        const targetSquare = Array.from(squares).find(square => 
            parseInt(square.dataset.x) === targetPos.x && parseInt(square.dataset.y) === targetPos.y
        );

        if (!startSquare || !targetSquare) return;

        // Get positions relative to the board
        const boardRect = boardElement.getBoundingClientRect();
        const startRect = startSquare.getBoundingClientRect();
        const targetRect = targetSquare.getBoundingClientRect();

        // Calculate start and end positions
        const startX = startRect.left + startRect.width / 2;
        const startY = startRect.top + startRect.height / 2;
        const endX = targetRect.left + targetRect.width / 2;
        const endY = targetRect.top + targetRect.height / 2;

        // Create musketball element
        const musketball = document.createElement('img');
        musketball.src = 'images/misc/musketball.png';
        musketball.style.cssText = `
            position: fixed;
            width: 20px;
            height: 20px;
            left: ${startX - 10}px;
            top: ${startY - 10}px;
            z-index: 5000;
            pointer-events: none;
            transition: all 0.3s linear;
        `;

        document.body.appendChild(musketball);

        // Trigger the animation on the next frame
        requestAnimationFrame(() => {
            // Animate to target position
            musketball.style.left = `${endX - 10}px`;
            musketball.style.top = `${endY - 10}px`;

            // Remove musketball after animation
            setTimeout(() => {
                if (musketball.parentNode) {
                    musketball.parentNode.removeChild(musketball);
                }
            }, 300);
        });
    }

    // Handle homeless man passive killing
    // Handle homeless man passive killing
    handleHomelessManKill() {
        let totalPiecesKilled = 0;

        // Loop through all homeless men
        for (const homelessMan of this.specialAbilities.homelessMen) {
            const homelessPos = homelessMan.position;

            // Verify the piece is still on the board and is a homeless man
            const piece = this.board.getPiece(homelessPos);
            if (!piece || piece.type !== PIECE_TYPES.HOMELESS_MAN) {
                // Remove invalid homeless men from the array
                const index = this.specialAbilities.homelessMen.indexOf(homelessMan);
                if (index > -1) {
                    this.specialAbilities.homelessMen.splice(index, 1);
                }
                continue;
            }

            // --- FIX: Update color from the actual piece on the board ---
            // This ensures converted pieces recognize their new team
            homelessMan.color = piece.color; 
            const homelessColor = piece.color;

            // Kill enemy pieces in diamond pattern (12 tiles) + knight moves (8 tiles) = 20 tiles total
            let piecesKilled = 0;
            const killedPositions = []; // Track positions for brick throwing animation

            // Diamond pattern: 2 tiles vertical/horizontal, 1 tile diagonal
            for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    // Skip center and corners (only diamond shape)
                    if (Math.abs(dx) + Math.abs(dy) > 2) continue;

                    const killPos = {x: homelessPos.x + dx, y: homelessPos.y + dy};
                    if (this.board.isValidPosition(killPos)) {
                        const targetPiece = this.board.getPiece(killPos);
                        if (targetPiece && targetPiece.color !== homelessColor && targetPiece.type !== PIECE_TYPES.HOMELESS_MAN) {
                            // KILL the piece - set to null (not convert to homeless man)
                            killedPositions.push(killPos);
                            this.board.setPiece(killPos, null);
                            piecesKilled++;
                            totalPiecesKilled++;
                        }
                    }
                }
            }

            // Knight moves: add 8 more tiles to reach 20 total affected tiles
            const knightMoves = [
                {x: 1, y: 2}, {x: 1, y: -2}, {x: -1, y: 2}, {x: -1, y: -2},
                {x: 2, y: 1}, {x: 2, y: -1}, {x: -2, y: 1}, {x: -2, y: -1}
            ];

            knightMoves.forEach(move => {
                const killPos = {x: homelessPos.x + move.x, y: homelessPos.y + move.y};
                if (this.board.isValidPosition(killPos)) {
                    const targetPiece = this.board.getPiece(killPos);
                    if (targetPiece && targetPiece.color !== homelessColor && targetPiece.type !== PIECE_TYPES.HOMELESS_MAN) {
                        // KILL the piece - set to null (not convert to homeless man)
                        killedPositions.push(killPos);
                        this.board.setPiece(killPos, null);
                        piecesKilled++;
                        totalPiecesKilled++;
                    }
                }
            });

            // Trigger brick throwing animation for each killed piece
            if (piecesKilled > 0) {
                // Play homeless man kill sound
                const randomSound = Math.floor(Math.random() * 5) + 1;
                this.audio[`homeless${randomSound}`].play().catch(e => console.log('Audio play error:', e));
                
                this.throwBricksAtKilledPieces(killedPositions, homelessPos);
            }
        }

        // Update UI after all killing is done
        if (totalPiecesKilled > 0) {
            this.updateUI();
        }
    }

    // Handle La Cucaracha passive ability
    handleLaCucarachaAbility() {
        // Find all La Cucaracha pieces on the board
        const laCucarachas = [];
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === PIECE_TYPES.LA_CUCARACHA) {
                    laCucarachas.push({position: {x, y}, color: piece.color});
                }
            }
        }

        // Check each La Cucaracha for conversion conditions
        for (const cucaracha of laCucarachas) {
            const cucarachaPos = cucaracha.position;
            const cucarachaColor = cucaracha.color;

            // Count adjacent pieces and check for enemy pieces
            let adjacentPieces = 0;
            let hasEnemyPiece = false;
            const adjacentPositions = [];

            // Check all 8 adjacent squares
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue; // Skip center

                    const checkPos = {x: cucarachaPos.x + dx, y: cucarachaPos.y + dy};
                    if (this.board.isValidPosition(checkPos)) {
                        const adjacentPiece = this.board.getPiece(checkPos);
                        if (adjacentPiece) {
                            adjacentPieces++;
                            adjacentPositions.push(checkPos);
                            if (adjacentPiece.color !== cucarachaColor) {
                                hasEnemyPiece = true;
                            }
                        }
                    }
                }
            }

            // If adjacent to 3+ pieces and at least one enemy piece, trigger conversion
            if (adjacentPieces >= 3 && hasEnemyPiece) {
                // Convert all enemy pieces in adjacent positions to friendly
                adjacentPositions.forEach(pos => {
                    const piece = this.board.getPiece(pos);
                    if (piece && piece.color !== cucarachaColor) {
                        piece.color = cucarachaColor; // Convert to friendly
                    }
                });

                // Remove La Cucaracha from the board
                this.board.setPiece(cucarachaPos, null);

                // Remove from laCucarachas array
                const index = laCucarachas.indexOf(cucaracha);
                if (index > -1) {
                    laCucarachas.splice(index, 1);
                }

                // Transform La Cucaracha into Mexican or Homeless Man (50% chance)
                const transformToMexican = Math.random() < 0.5;
                if (transformToMexican) {
                    this.board.setPiece(cucarachaPos, new Mexican(cucarachaColor));
                } else {
                    this.board.setPiece(cucarachaPos, new HomelessMan(cucarachaColor));
                    // Add to homeless men list for passive killing
                    this.specialAbilities.homelessMen.push({
                        position: cucarachaPos,
                        color: cucarachaColor
                    });
                }
            }
        }

        // Update UI after all conversions and transformations
        this.updateUI();
    }

    // Throw bricks at killed pieces
    throwBricksAtKilledPieces(killedPositions, homelessPos) {
        killedPositions.forEach((targetPos, index) => {
            // Add a small delay between each brick throw
            setTimeout(() => {
                this.createBrickAnimation(homelessPos, targetPos);
            }, index * 200); // 200ms delay between each brick
        });
    }

    // Create brick animation from start to target position
    createBrickAnimation(startPos, targetPos) {
        // Get the board element and square elements
        const boardElement = document.querySelector('.board');
        const squares = document.querySelectorAll('.square');
        
        if (!boardElement) return;

        // Find the start and target squares
        const startSquare = Array.from(squares).find(square => 
            parseInt(square.dataset.x) === startPos.x && parseInt(square.dataset.y) === startPos.y
        );
        const targetSquare = Array.from(squares).find(square => 
            parseInt(square.dataset.x) === targetPos.x && parseInt(square.dataset.y) === targetPos.y
        );

        if (!startSquare || !targetSquare) return;

        // Get positions relative to the board
        const boardRect = boardElement.getBoundingClientRect();
        const startRect = startSquare.getBoundingClientRect();
        const targetRect = targetSquare.getBoundingClientRect();

        // Calculate start and end positions
        const startX = startRect.left + startRect.width / 2;
        const startY = startRect.top + startRect.height / 2;
        const endX = targetRect.left + targetRect.width / 2;
        const endY = targetRect.top + targetRect.height / 2;

        // Create brick element
        const brick = document.createElement('img');
        brick.src = 'images/misc/brick.png';
        brick.style.cssText = `
            position: fixed;
            width: 30px;
            height: 30px;
            left: ${startX - 15}px;
            top: ${startY - 15}px;
            z-index: 5000;
            pointer-events: none;
            transition: all 0.5s cubic-bezier(0.25, 0.46, 0.45, 0.94);
        `;

        document.body.appendChild(brick);

        // Trigger the animation on the next frame
        requestAnimationFrame(() => {
            // Add a slight random rotation for visual effect
            const randomRotation = Math.random() * 360;
            const midX = (startX + endX) / 2 + (Math.random() - 0.5) * 50; // Slight curve
            const midY = (startY + endY) / 2 - 100; // Arc upward

            // Animate to midpoint first (arc)
            brick.style.left = `${midX - 15}px`;
            brick.style.top = `${midY - 15}px`;
            brick.style.transform = `rotate(${randomRotation}deg)`;

            // Then animate to final position
            setTimeout(() => {
                brick.style.left = `${endX - 15}px`;
                brick.style.top = `${endY - 15}px`;
                brick.style.transform = `rotate(${randomRotation + 180}deg)`;

                // Remove brick after animation
                setTimeout(() => {
                    if (brick.parentNode) {
                        brick.parentNode.removeChild(brick);
                    }
                }, 500);
            }, 250);
        });
    }

    // Helper methods
    hasPiece(pieceType, color) {
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === pieceType && piece.color === color) {
                    return true;
                }
            }
        }
        return false;
    }

    countPiecesOfType(pieceType, color) {
        let count = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === pieceType && piece.color === color) {
                    count++;
                }
            }
        }
        return count;
    }

    removePiece(pieceType, color) {
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === pieceType && piece.color === color) {
                    this.board.setPiece({x, y}, null);
                    return true;
                }
            }
        }
        return false;
    }

    removeAllPieces(pieceType, color) {
        let removed = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === pieceType && piece.color === color) {
                    this.board.setPiece({x, y}, null);
                    removed++;
                }
            }
        }
        return removed;
    }

    // Show knight promotion dialog
    // --- Add the bypass lock inside showKnightPromotionDialog ---
    async showKnightPromotionDialog() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; }
                    this.board.setPiece(data.coords, new MegaKnight('black'));
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: linear-gradient(135deg, #37474f, #263238); color: #ffeb3b; padding: 30px; border-radius: 15px; border: 4px solid #b0bec5; font-family: 'Impact', sans-serif; box-shadow: 0 10px 25px rgba(0,0,0,0.8); z-index: 3000; text-align: center;`;
            
            const knights = [];
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const p = this.board.getPiece({x,y});
                    if (p && p.type === PIECE_TYPES.KNIGHT && p.color === this.currentTurn) knights.push({x,y});
                }
            }

            if (knights.length === 0) {
                dialog.innerHTML = `<h3 style="font-family:Arial; color:white;">No Knights available!</h3>`;
                document.body.appendChild(dialog);
                setTimeout(() => { 
                    dialog.remove(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null });
                    resolve(); 
                }, 2000); 
                return;
            }

            dialog.innerHTML = `<h2 style="margin: 0 0 15px 0; letter-spacing: 2px;">🛡️ MEGA KNIGHT DROP 🛡️</h2><p style="margin-bottom: 20px; font-family: Arial; color: #cfd8dc;">Select a Knight to promote:</p>`;
            const container = document.createElement('div');
            knights.forEach(pos => {
                const btn = document.createElement('button');
                btn.textContent = `${String.fromCharCode(97+pos.x)}${8-pos.y}`;
                btn.style.cssText = "padding: 15px 25px; margin: 5px; cursor: pointer; background: #607d8b; color: white; border: 2px solid #ffeb3b; font-size: 18px; font-weight: bold; border-radius: 8px; transition: transform 0.2s;";
                btn.onclick = () => {
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: pos });
                    else { this.board.setPiece(pos, new MegaKnight(this.currentTurn)); this.updateUI(); }
                    dialog.remove(); resolve();
                };
                container.appendChild(btn);
            });
            dialog.appendChild(container); document.body.appendChild(dialog);
        });
    }

    // Place pawn ability
    async placePawn() {
        // Check if player has more pieces in bar
        const currentPieces = this.pieceBar[this.currentTurn];
        const opponentPieces = this.pieceBar[this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE];

        if (currentPieces <= opponentPieces) {
            this.setGameStatus("Need more pieces in bar than opponent!");
            return;
        }

        // Check if player has less than 8 pawns
        let pawnCount = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === PIECE_TYPES.PAWN && piece.color === this.currentTurn) {
                    pawnCount++;
                }
            }
        }

        if (pawnCount >= 8) {
            this.setGameStatus("Already have 8 pawns!");
            return;
        }

        // Show placement dialog
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: white;
            padding: 30px;
            border-radius: 10px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.3);
            z-index: 2500;
            text-align: center;
            font-family: Arial, sans-serif;
        `;

        const title = document.createElement('h3');
        title.textContent = 'Click a square to place pawn:';
        title.style.cssText = 'margin-bottom: 20px; color: #333;';

        dialog.appendChild(title);
        document.body.appendChild(dialog);

        // Highlight valid squares (not first or last row)
        const squares = document.querySelectorAll('.square');
        squares.forEach(square => {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);

            // Valid if not first or last row and empty
            if (y > 0 && y < 7 && !this.board.getPiece({x, y})) {
                square.classList.add('valid-placement');
                square.addEventListener('click', () => {
                    this.board.setPiece({x, y}, new Pawn(this.currentTurn));
                    dialog.remove();
                    // Remove highlighting
                    squares.forEach(s => s.classList.remove('valid-placement'));
                    this.updateUI();
                });
            }
        });

        // Cancel button
        const cancelButton = document.createElement('button');
        cancelButton.textContent = 'Cancel';
        cancelButton.style.cssText = `
            margin-top: 20px;
            padding: 10px 20px;
            background: #f44336;
            color: white;
            border: none;
            border-radius: 5px;
            cursor: pointer;
        `;

        cancelButton.addEventListener('click', () => {
            dialog.remove();
            squares.forEach(s => s.classList.remove('valid-placement'));
            this.nukePlacementActive = false; // Reset placement flag
        });

        dialog.appendChild(cancelButton);
    }

    // Animate nuke explosion sequence
    async animateNukeExplosion(centerX, centerY) {
        // Play explosion sound
        this.audio.explosion.play().catch(e => console.log('Audio play error:', e));

        // Create nuke element at a random edge position
        const nukeImg = document.createElement('img');
        nukeImg.src = 'images/misc/nuke.png';
        nukeImg.style.cssText = `
            position: fixed;
            width: 40px;
            height: 40px;
            z-index: 5000;
            pointer-events: none;
        `;

        // Start position: random edge of screen
        const screenWidth = window.innerWidth;
        const screenHeight = window.innerHeight;
        const startX = Math.random() < 0.5 ? -50 : screenWidth + 50;
        const startY = Math.random() * screenHeight;

        nukeImg.style.left = `${startX}px`;
        nukeImg.style.top = `${startY}px`;
        document.body.appendChild(nukeImg);

        // Get target position (center of explosion area)
        const squares = document.querySelectorAll('.square');
        const centerSquare = Array.from(squares).find(square =>
            parseInt(square.dataset.x) === centerX && parseInt(square.dataset.y) === centerY
        );

        if (!centerSquare) {
            document.body.removeChild(nukeImg);
            return;
        }

        const centerRect = centerSquare.getBoundingClientRect();
        const targetX = centerRect.left + centerRect.width / 2 - 20; // Center of square
        const targetY = centerRect.top + centerRect.height / 2 - 20;

        // Animate nuke to center
        nukeImg.style.transition = 'all 1.5s cubic-bezier(0.25, 0.46, 0.45, 0.94)';
        nukeImg.style.left = `${targetX}px`;
        nukeImg.style.top = `${targetY}px`;

        // After nuke reaches center, show explosion and remove nuke
        setTimeout(() => {
            document.body.removeChild(nukeImg);

            // Create one large explosion covering the 3x3 area
            const explosionSquare = centerSquare;
            const explosionImg = document.createElement('img');
            explosionImg.src = 'images/misc/explosion.gif';
            explosionImg.style.cssText = `
                position: absolute;
                width: 300%; /* Cover 3x3 squares */
                height: 300%;
                top: -100%; /* Center on the center square */
                left: -100%;
                z-index: 4000;
                pointer-events: none;
                animation: pulse 1s ease-out;
            `;
            
            // Add CSS animation keyframes for pulse effect
            const style = document.createElement('style');
            style.textContent = `
                @keyframes pulse {
                    0% { transform: scale(0.8); opacity: 1; }
                    50% { transform: scale(1.2); opacity: 0.8; }
                    100% { transform: scale(1); opacity: 0; }
                }
            `;
            document.head.appendChild(style);

            explosionSquare.style.position = 'relative';
            explosionSquare.appendChild(explosionImg);

            // Remove explosion after animation (make it last longer)
            setTimeout(() => {
                if (explosionImg.parentNode) {
                    explosionImg.parentNode.removeChild(explosionImg);
                }
                // Remove the style element after use
                if (style.parentNode) {
                    style.parentNode.removeChild(style);
                }
            }, 2000); // Make explosion last 2 seconds instead of 1
        }, 1500); // Wait for nuke animation to complete
    }

    createBloodEffect(targetPos) {
        const squareElement = document.querySelector(`.square[data-x="${targetPos.x}"][data-y="${targetPos.y}"]`);
        if (!squareElement) return;

        const particles = [];

        // 1. Create a batch of particles
        for (let i = 0; i < 15; i++) {
            const particle = document.createElement('div');
            particle.classList.add('blood-particle');
            
            // Ensure fixed positioning so we can use screen coordinates
            particle.style.position = 'fixed'; 
            
            document.body.appendChild(particle);

            particles.push({
                element: particle,
                // Random spread relative to center
                offsetX: (Math.random() - 0.5) * 40,
                offsetY: (Math.random() - 0.5) * 40,
                // Physics state
                dropY: 0,
                velocity: 0,
                opacity: 1,
                // Reduced fade speed so they last longer (was 0.01 + ...)
                decay: 0.005 + Math.random() * 0.015 
            });
        }

        // 2. Animation Loop
        const animate = () => {
            // Get the square's CURRENT position on screen (handles flip/scroll/resize)
            const rect = squareElement.getBoundingClientRect();
            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;
            
            let activeParticles = false;

            particles.forEach(p => {
                if (p.opacity <= 0) return;
                activeParticles = true;

                // Physics: Gravity increases velocity
                // LOWERED from 0.5 to 0.1 for slower fall
                p.velocity += 0.1; 
                p.dropY += p.velocity;
                p.opacity -= p.decay;

                // Update DOM
                if (p.opacity <= 0) {
                    p.element.remove();
                } else {
                    // Position = Square Center + Random Offset + Gravity Drop
                    p.element.style.left = `${centerX + p.offsetX}px`;
                    p.element.style.top = `${centerY + p.offsetY + p.dropY}px`;
                    p.element.style.opacity = p.opacity;
                }
            });

            // Continue loop as long as particles exist
            if (activeParticles) {
                requestAnimationFrame(animate);
            }
        };

        // Start the loop
        requestAnimationFrame(animate);
    }

    // Place nuke ability
    async placeNuke() {
        if (this.nukeCount[this.currentTurn] <= 0 || this.nukePlacementActive) return;
        
        // --- MULTIPLAYER INVENTORY SYNC ---
        if (this.network && this.network.isHost && this.currentTurn === 'black') {
            this.network.pendingPlacementResolve = (coords) => {
                this.animateNukeExplosion(coords.x, coords.y);
                this.network.sendHostAction('ANIMATE_NUKE', {x: coords.x, y: coords.y});
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (this.board.isValidPosition({x: coords.x + dx, y: coords.y + dy})) {
                            this.board.setPiece({x: coords.x + dx, y: coords.y + dy}, null);
                        }
                    }
                }
                this.nukeCount['black']--; this.updateUI();
            }; 
            return;
        }
        if (this.network && !this.network.isHost) this.network.sendAction('SYNC_INVENTORY_USE', 'nuke');
        if (this.nukeCount[this.currentTurn] <= 0) {
            this.setGameStatus("No nukes available!");
            return;
        }

        if (this.nukePlacementActive) {
            this.setGameStatus("Nuke placement already active!");
            return;
        }

        this.nukePlacementActive = true;

        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            background: #FF5722;
            color: white;
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.4);
            z-index: 3000;
            text-align: center;
            font-family: Arial, sans-serif;
            font-size: 20px;
            font-weight: bold;
            max-width: 400px;
            width: auto;
            border: 3px solid #D84315;
        `;

        const title = document.createElement('div');
        title.textContent = '💣 NUKE DEPLOYMENT! 💣';
        title.style.cssText = 'font-size: 24px; margin-bottom: 15px; color: #FFEB3B;';

        const instruction = document.createElement('div');
        instruction.textContent = 'Click a square to detonate the nuke';
        instruction.style.cssText = 'font-size: 18px; margin-bottom: 15px;';

        const warning = document.createElement('div');
        warning.textContent = 'WARNING: Destroys all pieces in 3x3 area!';
        warning.style.cssText = 'font-size: 14px; color: #FFCDD2; font-style: italic;';

        dialog.appendChild(title);
        dialog.appendChild(instruction);
        dialog.appendChild(warning);
        document.body.appendChild(dialog);

        const squares = document.querySelectorAll('.square');

        // FIX 2: Cleanup List Pattern to prevent multiple detonations
        const cleanupList = [];
        const cleanup = () => {
            cleanupList.forEach(fn => fn()); // Remove all listeners
            dialog.remove();
            squares.forEach(s => s.classList.remove('valid-placement'));
            this.nukePlacementActive = false;
        };

        squares.forEach(square => {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);

            square.classList.add('valid-placement');

            const clickHandler = (e) => {
                e.stopPropagation();

                // Start nuke explosion sequence
                // --- ROUTING: Guest sends choice back to Host ---
                            if (this.network && !this.network.isHost) {
                                this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                                cleanup();
                                return;
                            }
                            this.animateNukeExplosion(x, y);
                            if (this.network && this.network.isHost) {
                                this.network.sendHostAction('ANIMATE_NUKE', {x, y});
                            }

                // Detonate nuke
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const targetX = x + dx;
                        const targetY = y + dy;
                        if (this.board.isValidPosition({x: targetX, y: targetY})) {
                            this.board.setPiece({x: targetX, y: targetY}, null);
                        }
                    }
                }

                this.nukeCount[this.currentTurn]--; // Decrement nuke count for current player

                cleanup(); // Removes listeners from ALL squares immediately
                this.updateUI();
            };

            square.addEventListener('click', clickHandler);
            cleanupList.push(() => square.removeEventListener('click', clickHandler));
        });

        const cancelButton = document.createElement('button');
        cancelButton.textContent = 'Cancel';
        cancelButton.style.cssText = `
            margin-top: 20px;
            padding: 10px 20px;
            background: #666;
            color: white;
            border: none;
            border-radius: 5px;
            cursor: pointer;
        `;

        cancelButton.addEventListener('click', cleanup);
        dialog.appendChild(cancelButton);
    }
    // --- LEBRON JAMES LOGIC ---

    // Handle the Place button click
    handlePlaceButton() {
        if (!this.isLocalPlayersTurn()) return; // <-- ADD THIS
        const hasNuke = this.nukeCount[this.currentTurn] > 0;
        const hasLeBron = this.lebronCount[this.currentTurn] > 0;

        if (hasNuke && hasLeBron) {
            this.showPlacementChoiceDialog();
        } else if (hasNuke) {
            this.placeNuke();
        } else if (hasLeBron) {
            this.placeLeBron();
        } else {
            this.setGameStatus("Nothing to place!");
        }
    }

    // Dialog to choose between Nuke and LeBron
    showPlacementChoiceDialog() {
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: #333;
            color: white;
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6);
            z-index: 4000;
            text-align: center;
            font-family: Arial, sans-serif;
            border: 2px solid gold;
        `;

        const title = document.createElement('h3');
        title.textContent = 'Choose Weapon';
        title.style.cssText = 'margin-bottom: 20px; color: gold;';

        const btnContainer = document.createElement('div');
        btnContainer.style.cssText = 'display: flex; gap: 20px; justify-content: center;';

        const nukeBtn = document.createElement('button');
        nukeBtn.textContent = '☢️ Nuke';
        nukeBtn.style.cssText = 'padding: 10px 20px; background: #FF5722; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px;';
        nukeBtn.onclick = () => {
            dialog.remove();
            this.placeNuke();
        };

        const lebronBtn = document.createElement('button');
        lebronBtn.textContent = '🏀 LeBron';
        lebronBtn.style.cssText = 'padding: 10px 20px; background: #9C27B0; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px;';
        lebronBtn.onclick = () => {
            dialog.remove();
            this.placeLeBron();
        };

        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = 'Cancel';
        cancelBtn.style.cssText = 'padding: 10px 20px; background: #666; color: white; border: none; border-radius: 5px; cursor: pointer; font-size: 16px; margin-top: 15px; display: block; margin-left: auto; margin-right: auto;';
        cancelBtn.onclick = () => dialog.remove();

        btnContainer.appendChild(nukeBtn);
        btnContainer.appendChild(lebronBtn);
        dialog.appendChild(title);
        dialog.appendChild(btnContainer);
        dialog.appendChild(cancelBtn);
        document.body.appendChild(dialog);
    }

    // Place LeBron James ability
    async placeLeBron() {
        if (this.lebronPlacementActive) return;
        
        // --- MULTIPLAYER INVENTORY SYNC ---
        if (this.network && this.network.isHost && this.currentTurn === 'black') {
            this.network.pendingPlacementResolve = (coords) => {
                this.animateLeBron(coords.y);
                this.network.sendHostAction('ANIMATE_LEBRON', {y: coords.y});
                setTimeout(() => {
                    for (let col = 0; col < 8; col++) this.board.setPiece({x: col, y: coords.y}, null);
                    this.lebronCount['black']--; this.updateUI();
                }, 100);
            }; 
            return;
        }
        if (this.network && !this.network.isHost) this.network.sendAction('SYNC_INVENTORY_USE', 'lebron');
        if (this.lebronPlacementActive) return;
        this.lebronPlacementActive = true;

        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            background: #5E35B1; 
            color: white;
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.4);
            z-index: 3000;
            text-align: center;
            font-family: Arial, sans-serif;
            font-size: 20px;
            font-weight: bold;
            max-width: 400px;
            width: auto;
            border: 3px solid #FFFF00; /* Lakers Yellow */
        `;

        dialog.innerHTML = `
            <div style="font-size: 24px; margin-bottom: 15px; color: #FFFF00;">🏀 LEBRON JAMES! 🏀</div>
            <div style="font-size: 18px; margin-bottom: 15px;">Click a row to clear it out!</div>
            <div style="font-size: 14px; color: #D1C4E9; font-style: italic;">(Clears the entire rank)</div>
        `;

        document.body.appendChild(dialog);

        const squares = document.querySelectorAll('.square');
        const cleanupList = [];

        const cleanup = () => {
            cleanupList.forEach(fn => fn());
            dialog.remove();
            squares.forEach(s => s.classList.remove('valid-placement'));
            this.lebronPlacementActive = false;
        };

        // Add Cancel button
        const cancelButton = document.createElement('button');
        cancelButton.textContent = 'Cancel';
        cancelButton.style.cssText = 'margin-top: 20px; padding: 10px 20px; background: #666; color: white; border: none; border-radius: 5px; cursor: pointer;';
        cancelButton.addEventListener('click', cleanup);
        dialog.appendChild(cancelButton);

        squares.forEach(square => {
            const x = parseInt(square.dataset.x);
            const y = parseInt(square.dataset.y);

            square.classList.add('valid-placement');

            const clickHandler = (e) => {
                e.stopPropagation();
                // --- ROUTING: Guest sends choice back to Host ---
                            if (this.network && !this.network.isHost) {
                                this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                                cleanup();
                                return;
                            }
                // 1. Animate LeBron
                this.animateLeBron(y);
                if (this.network && this.network.isHost) {
                    this.network.sendHostAction('ANIMATE_LEBRON', { y });
                }

                // 2. Clear the Row logic (delayed slightly to match animation start)
                setTimeout(() => {
                    for (let col = 0; col < 8; col++) {
                        this.board.setPiece({x: col, y: y}, null);
                    }
                    this.updateUI();
                }, 1000); // Clear pieces as he runs through

                this.lebronCount[this.currentTurn]--;
                cleanup();
            };

            square.addEventListener('click', clickHandler);
            cleanupList.push(() => square.removeEventListener('click', clickHandler));
        });
    }

    animateLeBron(rowIndex) {
        this.audio.lebronJames.play().catch(e => console.log('Audio error:', e));
        const boardElement = document.querySelector('.board');
        if (!boardElement) return;
        const boardRect = boardElement.getBoundingClientRect();
        
        // Check if board is flipped to adjust visual position
        const isFlipped = boardElement.classList.contains('flipped');

        // Calculate Y position (center of the row)
        // We calculate row height dynamically to support board resizing
        const rowHeight = boardRect.height / 8;
        
        // If flipped: Row 0 (Black Home) is visually at the bottom (index 7)
        // If normal: Row 0 is visually at the top (index 0)
        const visualRowIndex = isFlipped ? (7 - rowIndex) : rowIndex;

        const topPos = boardRect.top + (visualRowIndex * rowHeight);
        const startLeft = boardRect.left - 60; // Start off-screen left
        const endLeft = boardRect.right; // End off-screen right

        // Create Container for animations
        const container = document.createElement('div');
        container.style.cssText = `
            position: fixed;
            top: ${topPos}px;
            left: ${startLeft}px;
            width: ${rowHeight}px;
            height: ${rowHeight}px;
            z-index: 5000;
            pointer-events: none;
            transition: left 2s linear;
        `;

        // LeBron Image
        const lebronImg = document.createElement('img');
        lebronImg.src = 'images/misc/lebronjames.png';
        lebronImg.style.cssText = `
            width: 100%;
            height: 100%;
            position: absolute;
            top: 0;
            left: 0;
            object-fit: contain;
        `;

        // Basketball Image (Dribbling)
        const ballImg = document.createElement('img');
        ballImg.src = 'images/misc/basketball.png';
        ballImg.style.cssText = `
            width: 40%;
            height: 40%;
            position: absolute;
            bottom: 0;
            right: -10px;
            animation: dribble 0.3s infinite alternate;
        `;

        // Add Dribble Keyframes dynamically
        const styleSheet = document.createElement("style");
        styleSheet.innerText = `
            @keyframes dribble {
                from { transform: translateY(0); }
                to { transform: translateY(-25px); }
            }
        `;
        document.head.appendChild(styleSheet);

        container.appendChild(lebronImg);
        container.appendChild(ballImg);
        document.body.appendChild(container);

        // Trigger Move
        requestAnimationFrame(() => {
            container.style.left = `${endLeft}px`;
        });

        // Cleanup
        setTimeout(() => {
            container.remove();
            styleSheet.remove();
        }, 2000);
    }
    // Place mega knight ability
    async placeMegaKnight() {
        if (this.pieceBar[this.currentTurn] < 8) {
            this.setGameStatus("Need 8 pieces in bar to place mega knight!");
            return;
        }
        if (this.hasMegaKnight[this.currentTurn]) {
            this.setGameStatus("Already have a mega knight!");
            return;
        }

        return new Promise((resolve) => {
            // Host waiting for Guest
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.sendHostAction('REQUEST_PLACEMENT', { type: 'mega_knight' });
                this.network.pendingPlacementResolve = (coords) => {
                    this.board.setPiece(coords, new MegaKnight('black'));
                    this.hasMegaKnight['black'] = true;
                    this.updateUI();
                    resolve();
                };
                return; 
            }

            // Guest waiting for Host (SECURITY FIX)
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed; bottom: -300px; right: -500px; background: #4CAF50;
                color: white; padding: 30px; border-radius: 15px; box-shadow: 0 6px 25px rgba(0,0,0,0.4);
                z-index: 3000; text-align: center; font-family: Arial, sans-serif; font-size: 20px;
                font-weight: bold; max-width: 400px; width: auto; border: 3px solid #45a049;
            `;

            dialog.innerHTML = `
                <div style="font-size: 24px; margin-bottom: 15px; color: #333;">🏆 MEGA KNIGHT EARNED! 🏆</div>
                <div style="font-size: 18px; margin-bottom: 15px; color: #333;">Choose where to place your ${this.currentTurn} Mega Knight</div>
            `;
            document.body.appendChild(dialog);

            const squares = document.querySelectorAll('.square');
            squares.forEach(square => {
                const x = parseInt(square.dataset.x);
                const y = parseInt(square.dataset.y);

                if (!this.board.getPiece({x, y})) {
                    square.classList.add('valid-placement');
                    
                    const clickHandler = (e) => {
                        e.stopPropagation();
                        dialog.remove();
                        squares.forEach(s => s.classList.remove('valid-placement'));

                        if (this.network && !this.network.isHost) {
                            this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                            resolve(); return;
                        }

                        this.board.setPiece({x, y}, new MegaKnight(this.currentTurn));
                        this.hasMegaKnight[this.currentTurn] = true;
                        this.updateUI();
                        resolve();
                    };
                    
                    square.addEventListener('click', clickHandler);
                }
            });

            // SCOPE FIX: Move Cancel button creation INSIDE the Promise
            const cancelButton = document.createElement('button');
            cancelButton.textContent = 'Cancel';
            cancelButton.style.cssText = 'margin-top: 20px; padding: 10px 20px; background: #f44336; color: white; border: none; border-radius: 5px; cursor: pointer;';

            cancelButton.addEventListener('click', () => {
                dialog.remove();
                squares.forEach(s => s.classList.remove('valid-placement'));
                resolve(); 
            });

            dialog.appendChild(cancelButton);
        }); // <--- PROMISE NOW PROPERLY CLOSES HERE
    }

    // Trigger pawn placement for player with more pieces in bar
    triggerPawnPlacement() {
        const whitePieces = this.pieceBar.white;
        const blackPieces = this.pieceBar.black;

        if (whitePieces > blackPieces) {
            // White has advantage, can place pawn
            this.setGameStatus("White can place a pawn! (has more pieces in bar)");
        } else if (blackPieces > whitePieces) {
            // Black has advantage, can place pawn
            this.setGameStatus("Black can place a pawn! (has more pieces in bar)");
        }
        // If equal, no one gets pawn placement
    }

    // Automatically show pawn placement popup when qualifying for mega knight promotion
    async tryShowPawnPlacementPopup() {
        // Check which player has more pieces in bar (could be either player)
        const whitePieces = this.pieceBar.white;
        const blackPieces = this.pieceBar.black;

        let qualifyingPlayer = null;
        if (whitePieces > blackPieces) {
            qualifyingPlayer = COLORS.WHITE;
        } else if (blackPieces > whitePieces) {
            qualifyingPlayer = COLORS.BLACK;
        } else {
            return; // No one has advantage
        }

        // Check if qualifying player has less than 8 pawns
        let pawnCount = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.type === PIECE_TYPES.PAWN && piece.color === qualifyingPlayer) {
                    pawnCount++;
                }
            }
        }

        if (pawnCount >= 8) {
            return; // Already have max pawns
        }

        // Temporarily change currentTurn to the qualifying player for pawn placement
        const originalTurn = this.currentTurn;
        this.currentTurn = qualifyingPlayer;

        // Show the pawn placement popup
        await this.showPawnPlacementPopup();

        // Restore original turn (pawn placement doesn't change whose turn it is)
        this.currentTurn = originalTurn;
    }

    // Show pawn placement popup
    async showPawnPlacementPopup() {
        return new Promise((resolve) => {
            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                background: #4CAF50;
                color: white;
                padding: 30px;
                border-radius: 15px;
                box-shadow: 0 6px 25px rgba(0,0,0,0.4);
                z-index: 3000;
                text-align: center;
                font-family: Arial, sans-serif;
                font-size: 20px;
                font-weight: bold;
                max-width: 400px;
                width: 90%;
                border: 3px solid #45a049;
            `;

            const title = document.createElement('div');
            title.textContent = '🎉 MEGA KNIGHT BONUS! 🎉';
            title.style.cssText = 'font-size: 24px; margin-bottom: 15px; color: #ffeb3b;';

            const subtitle = document.createElement('div');
            subtitle.textContent = 'You have more pieces in the bar!';
            subtitle.style.cssText = 'font-size: 16px; margin-bottom: 20px; color: #e8f5e8;';

            const instruction = document.createElement('div');
            instruction.textContent = 'Click any highlighted square to place a pawn';
            instruction.style.cssText = 'font-size: 18px; margin-bottom: 15px;';

            const skipText = document.createElement('div');
            skipText.textContent = '(Press ESC to skip)';
            skipText.style.cssText = 'font-size: 14px; color: #c8e6c9; font-style: italic;';

            dialog.appendChild(title);
            dialog.appendChild(subtitle);
            dialog.appendChild(instruction);
            dialog.appendChild(skipText);
            document.body.appendChild(dialog);

            // Highlight valid squares (not first or last row)
            const squares = document.querySelectorAll('.square');
            let hasValidSquares = false;

            squares.forEach(square => {
                const x = parseInt(square.dataset.x);
                const y = parseInt(square.dataset.y);

                // Valid if not first or last row and empty
                if (y > 0 && y < 7 && !this.board.getPiece({x, y})) {
                    square.classList.add('valid-placement');
                    hasValidSquares = true;

                    square.addEventListener('click', () => {
                        this.board.setPiece({x, y}, new Pawn(this.currentTurn));
                        dialog.remove();
                        // Remove highlighting
                        squares.forEach(s => s.classList.remove('valid-placement'));
                        this.updateUI();
                        resolve();
                    });
                }
            });

            if (!hasValidSquares) {
                instruction.textContent = 'No valid squares available for pawn placement';
                skipText.textContent = '(Auto-skipping in 2 seconds...)';
                setTimeout(() => {
                    dialog.remove();
                    resolve();
                }, 2000);
            }

            // ESC to skip
            const escHandler = (e) => {
                if (e.key === 'Escape') {
                    dialog.remove();
                    squares.forEach(s => s.classList.remove('valid-placement'));
                    document.removeEventListener('keydown', escHandler);
                    resolve();
                }
            };
            document.addEventListener('keydown', escHandler);
        });
    }

    
    // Get piece display method (Unicode or custom image)
    async getPieceDisplay(piece) {
        // Always return Unicode symbol as base
        const result = { type: 'unicode', symbol: piece.getSymbol() };

        // If custom images enabled, check if image exists
        if (this.settings.customImages) {
            let imageType = piece.type;

            // Handle special piece type mappings for custom images
            // Converts internal types (e.g. 'royal_ghost') to file/CSS names (e.g. 'royal-ghost')
            if (piece.type === PIECE_TYPES.MEGA_KNIGHT) {
                imageType = 'mega-knight';
            } else if (piece.type === PIECE_TYPES.MUSKETEER) {
                imageType = 'musketeer';
            } else if (piece.type === PIECE_TYPES.HOMELESS_MAN) {
                imageType = 'homeless-man';
            } else if (piece.type === PIECE_TYPES.MEXICAN) {
                imageType = 'mexican';
            } else if (piece.type === PIECE_TYPES.LA_CUCARACHA) {
                imageType = 'la-cucaracha';
            } else if (piece.type === PIECE_TYPES.FREDDY_FAZBEAR) {
                imageType = 'freddy-fazbear';
            } else if (piece.type === PIECE_TYPES.ROYAL_GHOST) {
                imageType = 'royal-ghost';
             } else if (piece.type === PIECE_TYPES.BABY) {
                imageType = 'baby';
            } else if (piece.type === PIECE_TYPES.WALL) {
                imageType = 'wall'; 
            } else if (piece.type === PIECE_TYPES.IRS_AGENT) {
                imageType = 'irs-agent';
            } else if (piece.type === PIECE_TYPES.WAIFU) {
                imageType = 'waifu';
            } else if (piece.type === PIECE_TYPES.SAUL_GOODMAN) {
                imageType = 'saul-goodman';
            }
            else if (piece.type === PIECE_TYPES.IMPOSTOR) {
    imageType = 'impostor';
}
            
            

            const imageName = `images/pieces/${piece.color}-${imageType}.png`;
            const imageExists = await this.checkImageExists(imageName);

            if (imageExists) {
                result.type = 'image';
                result.className = `${piece.color}-${imageType}`;
            }
        }

        return result;
    }

    // Dice rolling functionality for single D6
    async rollSingleD6() {
        // Create a temporary display for the single die result
        let resultDisplay = document.getElementById('single-d6-result');
        if (!resultDisplay) {
            resultDisplay = document.createElement('div');
            resultDisplay.id = 'single-d6-result';
            resultDisplay.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: white;
                padding: 30px;
                border-radius: 10px;
                box-shadow: 0 4px 20px rgba(0,0,0,0.3);
                font-size: 48px;
                font-weight: bold;
                color: #333;
                z-index: 2000;
                text-align: center;
            `;
            document.body.appendChild(resultDisplay);
        }

        resultDisplay.style.display = 'block';
        resultDisplay.textContent = 'Rolling...';

        // Rolling animation
        for (let i = 0; i < 15; i++) {
            await new Promise(resolve => setTimeout(resolve, 80));
            const randomNum = Math.floor(Math.random() * 6) + 1;
            resultDisplay.textContent = randomNum;
        }

        // Final result
        const finalResult = Math.floor(Math.random() * 6) + 1;
        resultDisplay.textContent = finalResult;

        // Hide after 1 second
        setTimeout(() => {
            resultDisplay.style.display = 'none';
        }, 1000);
    }

    
    // Set dice face image
    setDiceFace(diceElement, number) {
        // Remove all dice face classes
        for (let i = 1; i <= 6; i++) {
            diceElement.classList.remove(`dice-${i}`);
        }
        // Add the correct dice face class
        diceElement.classList.add(`dice-${number}`);
    }

    // Convert position to algebraic notation
    positionToAlgebraic(position) {
        const files = 'abcdefgh';
        const ranks = '87654321';
        return files[position.x] + ranks[position.y];
    }

    // Convert move to algebraic notation
    moveToAlgebraic(move) {
        const piece = move.piece;
        const from = this.positionToAlgebraic(move.from);
        const to = this.positionToAlgebraic(move.to);

        // Include piece letter for knights, queens, rooks, bishops, kings (but not pawns)
        let pieceLetter = '';
        if (piece.type === PIECE_TYPES.KNIGHT) pieceLetter = 'N';
        else if (piece.type === PIECE_TYPES.QUEEN) pieceLetter = 'Q';
        else if (piece.type === PIECE_TYPES.ROOK) pieceLetter = 'R';
        else if (piece.type === PIECE_TYPES.BISHOP) pieceLetter = 'B';
        else if (piece.type === PIECE_TYPES.KING) pieceLetter = 'K';
        // Pawns don't get a letter

        return `${pieceLetter}${from}-${to}`;
    }

    // --- NEW OPENING DETECTOR LOGIC ---

    // 1. Pre-calculate the FEN (board state) for every opening in CHESS_OPENINGS
    precalculateOpenings() {
        console.log("Pre-calculating opening positions...");
        for (const [openingName, moves] of Object.entries(CHESS_OPENINGS)) {
            // Create a temporary board to simulate the opening
            const simBoard = new Board();
            let simTurn = COLORS.WHITE;
            let isValidSequence = true;

            for (const moveStr of moves) {
                const success = this.applyOpeningMove(simBoard, moveStr, simTurn);
                if (!success) {
                    // console.warn(`Could not parse move '${moveStr}' for opening '${openingName}'`);
                    isValidSequence = false;
                    break;
                }
                simTurn = simTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
            }

            if (isValidSequence) {
                // Map the final board state (FEN) to the opening name
                // If multiple move orders reach the same position, this handles it automatically
                this.openingPositions.set(simBoard.toFEN(), openingName);
            }
        }
    }

    // 2. Helper to apply a move string to a simulation board
    applyOpeningMove(board, moveStr, color) {
        let from = null;
        let to = null;

        // Handle Castling
        if (moveStr === "O-O") {
            const y = color === COLORS.WHITE ? 7 : 0;
            from = {x: 4, y: y}; // King
            to = {x: 6, y: y};
            // Move Rook manually for simulation
            board.movePiece({x: 7, y: y}, {x: 5, y: y});
        } else if (moveStr === "O-O-O") {
            const y = color === COLORS.WHITE ? 7 : 0;
            from = {x: 4, y: y};
            to = {x: 2, y: y};
            // Move Rook manually
            board.movePiece({x: 0, y: y}, {x: 3, y: y});
        } 
        // Handle Coordinate Moves (e.g., "e2-e4", "Ng1-f3", "Bf1-c4")
        else {
            // Extract the two coordinates using Regex (e.g. "g1" and "f3")
            const matches = moveStr.match(/([a-h][1-8]).*([a-h][1-8])/);
            if (matches && matches.length >= 3) {
                from = this.algebraicToPosition(matches[1]);
                to = this.algebraicToPosition(matches[2]);
            } else {
                // Fallback for strict algebraic (e.g. "Nxe4")
                // This is harder to simulate perfectly without move validation, 
                // but we can try to find a piece of the correct type that *could* move there.
                // For simplicity in this variant, we rely on the specific "Start-End" format 
                // found in 99% of your opening file.
                return false; 
            }
        }

        if (from && to) {
            // Apply move directly to squares
            const piece = board.getPiece(from);
            if (piece) {
                board.setPiece(to, piece);
                board.setPiece(from, null);
                return true;
            }
        }
        return false;
    }

    // Helper: "e2" -> {x: 4, y: 6}
    algebraicToPosition(alg) {
        const files = 'abcdefgh';
        const x = files.indexOf(alg[0]);
        const y = 8 - parseInt(alg[1]);
        return {x, y};
    }

    // 3. The New Check Opening Function
    checkOpening() {
        // Generate FEN for current board
        const currentFEN = this.board.toFEN();
        
        // Look it up in our pre-calculated map
        const openingName = this.openingPositions.get(currentFEN);

        if (openingName) {
            this.currentOpening = openingName;
            console.log(`Opening Detected: ${openingName}`);
        } else {
            // Keep the last known opening displayed, or clear it if you prefer:
            // this.currentOpening = null; 
        }
        
        this.updateOpeningDisplay();
    }

    updateOpeningDisplay() {
        const openingDisplay = document.getElementById('opening-display');
        if (openingDisplay) {
            openingDisplay.textContent = this.currentOpening ? `${this.currentOpening}` : '';
            
            // Add a visual flair for exact matches
            if (this.currentOpening) {
                openingDisplay.style.color = '#2e7d32';
                openingDisplay.style.textShadow = '0 0 5px rgba(46, 125, 50, 0.3)';
            }
        }
    }

    // Show pawn promotion dialog and return the chosen piece
    async showPromotionDialog(color) {
        return new Promise((resolve) => {
            // --- ONLINE MULTIPLAYER ROUTING ---
            if (this.network && this.network.connection && this.network.isHost && color === 'black') {
                this.network.sendHostAction('REQUEST_PROMOTION');
                this.network.pendingPromotionResolve = resolve;
                return;
            }
            // ----------------------------------
            const dialog = document.getElementById('promotion-dialog');
        const pieces = dialog.querySelectorAll('.promotion-piece');

            // Set up click handlers for each piece choice
            const handleChoice = (event) => {
                const pieceType = event.target.dataset.piece;
                let chosenPiece;

                switch (pieceType) {
                    case 'queen':
                        chosenPiece = new Queen(color);
                        break;
                    case 'rook':
                        chosenPiece = new Rook(color);
                        break;
                    case 'bishop':
                        chosenPiece = new Bishop(color);
                        break;
                    case 'knight':
                        chosenPiece = new Knight(color);
                        break;
                }

                // Hide dialog
                dialog.classList.remove('active');

                // Remove event listeners
                pieces.forEach(piece => {
                    piece.removeEventListener('click', handleChoice);
                });

                resolve(chosenPiece);
            };

            // Add event listeners
            pieces.forEach(piece => {
                piece.addEventListener('click', handleChoice);
            });

            // Show dialog
            dialog.classList.add('active');
        });
    }
    // --- PASTE THIS BEFORE THE END OF THE GAME CLASS ---

    // 1. Freddy Placement Logic
// --- FREDDY FAZBEAR LOGIC ---

    async placeFreddyFazbear() { return this._universalPlacement(FreddyFazbear, `background: #212121; color: #ff9800; border: 4px inset #5d4037; border-radius: 10px; font-family: 'Courier New', monospace; box-shadow: 0 0 25px #000; text-shadow: 2px 2px #000;`, `🐻 HAR HAR HAR HAR 🐻`, `Place Freddy Fazbear in the shadows...`); }
    async handleFreddyPassiveKilling(position) {
        const freddy = this.board.getPiece(position);
        if (!freddy) return;

        const leftPos = { x: position.x - 1, y: position.y };
        const rightPos = { x: position.x + 1, y: position.y };
        const targets = [leftPos, rightPos];
        let killedPositions = [];

        targets.forEach(pos => {
                if (this.board.isValidPosition(pos)) {
                    const targetPiece = this.board.getPiece(pos);
                    if (targetPiece && targetPiece.color !== freddy.color) {
                        // --- NEW: SAUL GOODMAN LEGAL PROTECTION ---
                        if (this.isLiabilityZone(pos, targetPiece.color)) return; 
                        
                        this.board.setPiece(pos, null); // Kill piece
                        killedPositions.push(pos);
                    }
                }
            });

        if (killedPositions.length > 0) {
            const currentPieces = this.pieceBar[freddy.color];
            const opponentColor = freddy.color === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
            const opponentPieces = this.pieceBar[opponentColor];
            
            // Condition: 3 less pieces OR 0-2 pieces total
            const isDisadvantaged = (opponentPieces - currentPieces >= 3) || (currentPieces <= 2);

            if (isDisadvantaged) {
                await this.showFreddyConversionDialog(killedPositions, freddy.color);
            }
        }
        this.updateUI();
    }

    // --- Replace your showFreddyConversionDialog method with this properly routed version ---
    async showFreddyConversionDialog(positions, color) {
        return new Promise((resolve) => {
            if (this.network && this.network.isHost && color === 'black') {
                this.network.sendHostAction('REQUEST_FREDDY_CONVERSION', positions);
                this.network.pendingPlacementResolve = (choice) => {
                    positions.forEach(pos => {
                        let pieceClass;
                        if(choice==='knight') pieceClass=Knight;
                        if(choice==='pawn') pieceClass=Pawn;
                        if(choice==='bishop') pieceClass=Bishop;
                        if(choice==='king') pieceClass=King;
                        this.board.setPiece(pos, new pieceClass('black'));
                    });
                    this.updateUI();
                    resolve();
                };
                return;
            }
            if (this.network && !this.network.isHost && color === 'white') {
                resolve(); return;
            }

            const dialog = document.createElement('div');
            // DIALOG STYLE: BOTTOM CENTER
            dialog.style.cssText = `
                position: fixed;
                bottom: 100px;
                left: 50%;
                transform: translateX(-50%);
                background: #333;
                color: white;
                padding: 20px;
                border-radius: 10px;
                z-index: 4000;
                text-align: center;
                border: 2px solid gold;
            `;

            dialog.innerHTML = `<h3 style="color: gold; margin-bottom: 10px;">Freddy Harvest!</h3><p>Convert captured pieces into:</p>`;

            const container = document.createElement('div');
            container.style.cssText = "display: flex; gap: 10px; justify-content: center; margin-top: 15px;";

            const options = [
                { type: 'knight', symbol: '♞', class: Knight },
                { type: 'pawn', symbol: '♟', class: Pawn },
                { type: 'bishop', symbol: '♝', class: Bishop },
                { type: 'king', symbol: '♚', class: King }
            ];

            options.forEach(opt => {
                const btn = document.createElement('button');
                btn.textContent = opt.symbol;
                btn.style.cssText = "font-size: 24px; width: 50px; height: 50px; cursor: pointer; background: #555; color: white;";
                
                btn.addEventListener('click', () => {
                    if (this.network && !this.network.isHost) {
                        this.network.sendAction('PLACEMENT_CHOSEN', opt.type);
                        dialog.remove();
                        resolve();
                        return;
                    }
                    positions.forEach(pos => {
                        this.board.setPiece(pos, new opt.class(color));
                    });
                    dialog.remove();
                    this.updateUI();
                    resolve();
                });
                container.appendChild(btn);
            });

            dialog.appendChild(container);
            document.body.appendChild(dialog);
            
        });
        
    }

    // 2. Freddy Passive Kill Logic
    async handleFreddyPassiveKilling(position) {
        const freddy = this.board.getPiece(position);
        if (!freddy) return;

        // Check left and right tiles
        const leftPos = { x: position.x - 1, y: position.y };
        const rightPos = { x: position.x + 1, y: position.y };
        const targets = [leftPos, rightPos];
        let killedPositions = [];

        targets.forEach(pos => {
                if (this.board.isValidPosition(pos)) {
                    const targetPiece = this.board.getPiece(pos);
                    if (targetPiece && targetPiece.color !== freddy.color) {
                        // --- NEW: SAUL GOODMAN LEGAL PROTECTION ---
                        if (this.isLiabilityZone(pos, targetPiece.color)) return; 
                        
                        this.board.setPiece(pos, null); // Kill piece
                        killedPositions.push(pos);
                    }
                }
            });

        // Conversion Logic
        if (killedPositions.length > 0) {
            const currentPieces = this.pieceBar[freddy.color];
            const opponentColor = freddy.color === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
            const opponentPieces = this.pieceBar[opponentColor];
            
            // Condition: 3 less pieces OR 0-2 pieces total
            const isDisadvantaged = (opponentPieces - currentPieces >= 3) || (currentPieces <= 2);

            if (isDisadvantaged) {
                await this.showFreddyConversionDialog(killedPositions, freddy.color);
            }
        }
        this.updateUI();
    }

    // 3. Freddy Conversion Dialog
    async showFreddyConversionDialog(positions, color) {
        return new Promise((resolve) => {
            const dialog = document.createElement('div');
            // DIALOG STYLE: BOTTOM CENTER
            dialog.style.cssText = `
                position: fixed;
                bottom: 100px;
                left: 50%;
                transform: translateX(-50%);
                background: #333;
                color: white;
                padding: 20px;
                border-radius: 10px;
                z-index: 4000;
                text-align: center;
                border: 2px solid gold;
            `;

            dialog.innerHTML = `<h3 style="color: gold; margin-bottom: 10px;">Freddy Harvest!</h3><p>Convert captured pieces into:</p>`;

            const container = document.createElement('div');
            container.style.cssText = "display: flex; gap: 10px; justify-content: center; margin-top: 15px;";

            const options = [
                { type: 'knight', symbol: '♞', class: Knight },
                { type: 'pawn', symbol: '♟', class: Pawn },
                { type: 'bishop', symbol: '♝', class: Bishop },
                { type: 'king', symbol: '♚', class: King }
            ];

            options.forEach(opt => {
                const btn = document.createElement('button');
                btn.textContent = opt.symbol;
                btn.style.cssText = "font-size: 24px; width: 50px; height: 50px; cursor: pointer; background: #555; color: white;";
                
                btn.addEventListener('click', () => {
                    positions.forEach(pos => {
                        this.board.setPiece(pos, new opt.class(color));
                    });
                    dialog.remove();
                    this.updateUI();
                    resolve();
                });
                container.appendChild(btn);
            });

            dialog.appendChild(container);
            document.body.appendChild(dialog);
            
        });
        
    }
    // Global passive kill handler for ALL Freddy Fazbear pieces
   async handleAllFreddyPassiveKills() {
        const processFreddyColor = async (color) => {
            let killedPositions = [];
            
            for (let y = 0; y < 8; y++) {
                for (let x = 0; x < 8; x++) {
                    const piece = this.board.getPiece({x, y});
                    if (piece && piece.type === PIECE_TYPES.FREDDY_FAZBEAR && piece.color === color) {
                        const targets = [{x: x - 1, y: y}, {x: x + 1, y: y}];
                        
                        targets.forEach(pos => {
                            if (this.board.isValidPosition(pos)) {
                                const targetPiece = this.board.getPiece(pos);
                                if (targetPiece && targetPiece.color !== color && targetPiece.type !== PIECE_TYPES.WALL) {
                                    // SAUL GOODMAN LEGAL PROTECTION
                                    if (this.isLiabilityZone(pos, targetPiece.color)) return; 
                                    
                                    this.createBloodEffect(pos);
                                    if (this.network && this.network.isHost) {
                                        this.network.sendHostAction('PLAY_BLOOD_EFFECT', pos);
                                    }
                                    this.board.setPiece(pos, null); 
                                    killedPositions.push(pos);
                                }
                            }
                        });
                    }
                }
            }

            if (killedPositions.length > 0) {
                this.audio.freddyKill.play().catch(e => console.log('Audio error:', e));
                this.audio.chomp.play().catch(e => console.log('Audio error:', e));
                if (this.network && this.network.isHost) {
                    this.network.sendHostAction('PLAY_SOUND', 'freddyKill');
                    this.network.sendHostAction('PLAY_SOUND', 'chomp');
                }

                const opponentColor = color === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
                const myBoardCount = this.countPieces(color);
                const opBoardCount = this.countPieces(opponentColor);
                const opPiecesBeforeKill = opBoardCount + killedPositions.length;
                const myBarCount = this.pieceBar[color];
                
                if ((opPiecesBeforeKill - myBoardCount >= 3) || (myBarCount <= 2)) {
                    await this.showFreddyConversionDialog(killedPositions, color);
                }
            }
        };

        // Process sequentially so dialogs don't overlap!
        await processFreddyColor('white');
        await processFreddyColor('black');
        
        this.updateUI();
    }
    // Helper to count pieces on the board
    countPieces(color) {
        let count = 0;
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const piece = this.board.getPiece({x, y});
                if (piece && piece.color === color) {
                    count++;
                }
            }
        }
        return count;
    }
    async showKingTransformationPopup() {
        return new Promise((resolve) => {
            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: linear-gradient(135deg, #1a1a1a, #4a4a4a);
                color: #00ffcc;
                padding: 30px;
                border-radius: 15px;
                box-shadow: 0 0 30px rgba(0, 255, 204, 0.5);
                z-index: 5000;
                text-align: center;
                font-family: 'Arial', sans-serif;
                border: 2px solid #00ffcc;
                min-width: 300px;
            `;

            const icon = document.createElement('div');
            icon.textContent = '👻';
            icon.style.cssText = 'font-size: 60px; margin-bottom: 20px; animation: float 2s infinite ease-in-out;';

            // Add floating animation style
            const styleSheet = document.createElement("style");
            styleSheet.innerText = `
                @keyframes float {
                    0% { transform: translateY(0px); opacity: 0.8; }
                    50% { transform: translateY(-10px); opacity: 1; }
                    100% { transform: translateY(0px); opacity: 0.8; }
                }
            `;
            document.head.appendChild(styleSheet);

            const title = document.createElement('h2');
            title.textContent = 'KING TRANSFORMED!';
            title.style.cssText = 'margin: 0 0 10px 0; text-shadow: 0 0 10px rgba(0,255,204,0.5);';

            const desc = document.createElement('p');
            desc.innerHTML = 'Your King has become a <b>Royal Ghost</b>!<br><br>It is currently <span style="color:#fff">INVULNERABLE</span>.<br>If it captures a piece, it will become vulnerable.';
            desc.style.cssText = 'font-size: 16px; line-height: 1.5; color: #eee;';

            const closeBtn = document.createElement('button');
            closeBtn.textContent = 'Continue';
            closeBtn.style.cssText = `
                margin-top: 20px;
                padding: 10px 30px;
                background: #00ffcc;
                color: #000;
                border: none;
                border-radius: 25px;
                font-weight: bold;
                font-size: 16px;
                cursor: pointer;
                transition: transform 0.2s;
            `;

            closeBtn.onmouseover = () => closeBtn.style.transform = 'scale(1.05)';
            closeBtn.onmouseout = () => closeBtn.style.transform = 'scale(1)';

            const close = () => {
                if(dialog.parentNode) dialog.parentNode.removeChild(dialog);
                if(styleSheet.parentNode) styleSheet.parentNode.removeChild(styleSheet);
                resolve();
            };

            closeBtn.onclick = close;

            dialog.appendChild(icon);
            dialog.appendChild(title);
            dialog.appendChild(desc);
            dialog.appendChild(closeBtn);
            document.body.appendChild(dialog);

            // Auto-close after 4 seconds if not clicked
            setTimeout(() => {
                if (document.body.contains(dialog)) {
                    close();
                }
            }, 4000);
        });
    }
    // Give Job Application ability
    // --- Add the bypass lock inside giveJobApplication ---
    async giveJobApplication() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; }
                    const target = this.board.getPiece(data.coords);
                    if (target) target.immobileTurns = 3;
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: #d32f2f; color: #ffeb3b; padding: 25px; border-radius: 15px; border: 6px dashed #ffeb3b; font-family: 'Impact', sans-serif; box-shadow: 0 10px 25px rgba(211, 47, 47, 0.6); z-index: 3000; text-align: center; min-width: 300px;`;
            dialog.innerHTML = `<div style="font-size: 28px; margin-bottom: 10px; letter-spacing: 1px;">🍔 YOU'RE HIRED! 🍔</div><div style="font-size: 18px; font-family: Arial;">Click an enemy piece to force them to work for 3 turns.</div>`;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            let enemiesFound = false;
            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x), y = parseInt(square.dataset.y);
                const p = this.board.getPiece({x, y});
                if (p && p.color !== this.currentTurn) {
                    enemiesFound = true;
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation(); cleanup();
                        if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        else {
                            const target = this.board.getPiece({x, y});
                            if (target) target.immobileTurns = 3;
                            this.updateUI();
                        }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });

            if (!enemiesFound) {
                dialog.innerHTML = `<div style="font-size: 20px;">No enemies to hire!</div>`;
                setTimeout(() => { 
                    cleanup(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null });
                    resolve(); 
                }, 2000);
            }
        });
    }
    // --- Add the bypass lock inside placeTheBaby ---
    async placeTheBaby() {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (coords) => {
                    this.board.setPiece(coords, new Baby('black')); this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); background: linear-gradient(135deg, #f8bbd0, #e1bee7); color: #880e4f; padding: 25px; border-radius: 30px; border: 4px dotted #f48fb1; font-family: 'Comic Sans MS', cursive, sans-serif; box-shadow: 0 10px 30px rgba(244, 143, 177, 0.6); z-index: 3000; text-align: center; min-width: 300px;`;
            dialog.innerHTML = `<div style="font-size: 24px; font-weight:bold; margin-bottom: 10px;">👶 BABY SHOWER! 👶</div><div style="font-size: 16px;">Place the baby on one of the highlighted random target squares!</div>`;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x), y = parseInt(square.dataset.y);
                const isTarget = this.currentBabyTargets && this.currentBabyTargets.some(t => t.x === x && t.y === y);
                
                if (isTarget) {
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation(); cleanup();
                        if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        else { this.board.setPiece({x, y}, new Baby(this.currentTurn)); this.updateUI(); }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });
        });
    }
exportState(silent = false) { 
        const stateObj = {
            currentTurn: this.currentTurn,
            rage: this.rage,
            pieceBar: this.pieceBar,
            slotSpins: this.slotSpins,
            nukeCount: this.nukeCount,
            lebronCount: this.lebronCount,
            hasMegaKnight: this.hasMegaKnight,
            moveHistoryLength: this.moveHistory.length, 
            kirkTurnsLeft: this.kirkTurnsLeft || 0, // <--- ADD THIS LINE
            specialAbilities: {
                superEnPassantWhite: this.specialAbilities.superEnPassantWhite,
                superEnPassantBlack: this.specialAbilities.superEnPassantBlack,
                bishopEnhancedWhite: this.specialAbilities.bishopEnhancedWhite,
                bishopEnhancedBlack: this.specialAbilities.bishopEnhancedBlack
            },
            board: []
        };
        
        // ... (keep the rest of the loop below exactly as it is)
        
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = this.board.getPiece({x, y});
                if (p) {
                    stateObj.board.push({
                        x, y,
                        type: p.type,
                        color: p.color,
                        hasMoved: p.hasMoved,
                        immobileTurns: p.immobileTurns || 0,
                        stationaryTurns: p.stationaryTurns,
                        vulnerable: p.vulnerable,
                        lastKillTurn: p.lastKillTurn
                    });
                }
            }
        }
        
        // Encode JSON to Base64 for a clean save code
        const exportCode = btoa(JSON.stringify(stateObj));
        
        // Use the visible text area
        const exportBox = document.getElementById('export-text');
        exportBox.value = exportCode;
        
        // --- ONLY SHOW ALERTS IF WE ARE MANUALLY EXPORTING ---
        if (!silent) {
            exportBox.style.display = 'block'; 
            exportBox.select(); 
            
            try {
                document.execCommand('copy');
                alert("Save Code copied to clipboard!");
            } catch (err) {
                alert("Auto-copy blocked. Please manually copy the text in the box.");
            }
        }
    }
    

    showImportDialog() {
        const dialog = document.createElement('div');
        dialog.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            background: #333; color: white; padding: 30px; border-radius: 15px;
            box-shadow: 0 6px 25px rgba(0,0,0,0.6); z-index: 5000; text-align: center;
            font-family: Arial, sans-serif; border: 3px solid #2196F3; width: 400px;
        `;
        
        dialog.innerHTML = `
            <h2 style="color: #64B5F6; margin-bottom: 15px;">📥 IMPORT GAME</h2>
            <p style="margin-bottom: 15px; font-size: 14px; color: #ccc;">Paste your exported Save Code below:</p>
            <textarea id="import-input" style="width: 100%; height: 100px; margin-bottom: 20px; background: #222; color: #fff; border: 1px solid #555; padding: 10px; border-radius: 5px;"></textarea>
            <div style="display: flex; gap: 10px; justify-content: center;">
                <button id="import-submit-btn" style="padding: 10px 20px; background: #4CAF50; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Load Game</button>
                <button id="import-cancel-btn" style="padding: 10px 20px; background: #f44336; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">Cancel</button>
            </div>
        `;
        document.body.appendChild(dialog);
        
        document.getElementById('import-cancel-btn').onclick = () => dialog.remove();
        document.getElementById('import-submit-btn').onclick = () => {
            const code = document.getElementById('import-input').value.trim();
            if (!code) {
                alert("Please enter a save code.");
                return;
            }
            try {
                this.importState(code);
                dialog.remove();
            } catch (err) {
                alert("Invalid save code. Could not load game.");
                console.error(err);
            }
        };
    }

    importState(base64Code) {
        // Decode and parse
        const jsonString = atob(base64Code);
        const stateObj = JSON.parse(jsonString);
        
        // Setup new game (resets logic, arrays, abilities)
        this.newGame(); 
        
        // Clear standard board
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                this.board.setPiece({x, y}, null);
            }
        }
        
        // Apply Global State
        this.currentTurn = stateObj.currentTurn || COLORS.WHITE;
        this.rage = stateObj.rage || { white: 0, black: 0 };
        this.pieceBar = stateObj.pieceBar || { white: 4, black: 4 };
        this.slotSpins = stateObj.slotSpins || { white: 3, black: 3 };
        this.nukeCount = stateObj.nukeCount || { white: 0, black: 0 };
        this.lebronCount = stateObj.lebronCount || { white: 0, black: 0 };
        this.hasMegaKnight = stateObj.hasMegaKnight || { white: false, black: false };
        this.kirkTurnsLeft = stateObj.kirkTurnsLeft || 0; // <--- ADD THIS LINE
        
        // --- FIX: RESTORE SPECIAL ABILITIES ---
        if (stateObj.specialAbilities) {
            this.specialAbilities.superEnPassantWhite = stateObj.specialAbilities.superEnPassantWhite || false;
            this.specialAbilities.superEnPassantBlack = stateObj.specialAbilities.superEnPassantBlack || false;
            this.specialAbilities.bishopEnhancedWhite = stateObj.specialAbilities.bishopEnhancedWhite || false;
            this.specialAbilities.bishopEnhancedBlack = stateObj.specialAbilities.bishopEnhancedBlack || false;
        }

        // ... (keep the rest of the function below exactly as it is)
        
        // Mock move history length to preserve ghost vulnerability timers
        if (stateObj.moveHistoryLength) {
            this.moveHistory = new Array(stateObj.moveHistoryLength).fill(null);
        } else {
            this.moveHistory = [];
        }

        const pieceClasses = {
            [PIECE_TYPES.PAWN]: Pawn, [PIECE_TYPES.KNIGHT]: Knight, [PIECE_TYPES.BISHOP]: Bishop,
            [PIECE_TYPES.ROOK]: Rook, [PIECE_TYPES.QUEEN]: Queen, [PIECE_TYPES.KING]: King,
            [PIECE_TYPES.MEGA_KNIGHT]: MegaKnight, [PIECE_TYPES.MUSKETEER]: Musketeer, [PIECE_TYPES.HOMELESS_MAN]: HomelessMan,
            [PIECE_TYPES.MEXICAN]: Mexican, [PIECE_TYPES.LA_CUCARACHA]: LaCucaracha, [PIECE_TYPES.FREDDY_FAZBEAR]: FreddyFazbear,
            [PIECE_TYPES.ROYAL_GHOST]: RoyalGhost, [PIECE_TYPES.BABY]: Baby, [PIECE_TYPES.WALL]: Wall,
            [PIECE_TYPES.IRS_AGENT]: IRSAgent, [PIECE_TYPES.WAIFU]: Waifu, [PIECE_TYPES.SAUL_GOODMAN]: SaulGoodman,
            [PIECE_TYPES.IMPOSTOR]: Impostor
        };

        // Reconstruct Board
        stateObj.board.forEach(pData => {
            const PieceClass = pieceClasses[pData.type];
            if (PieceClass) {
                const piece = new PieceClass(pData.color);
                piece.hasMoved = pData.hasMoved;
                piece.immobileTurns = pData.immobileTurns || 0;
                
                if (pData.stationaryTurns !== undefined) piece.stationaryTurns = pData.stationaryTurns;
                if (pData.vulnerable !== undefined) piece.vulnerable = pData.vulnerable;
                if (pData.lastKillTurn !== undefined) piece.lastKillTurn = pData.lastKillTurn;
                
                this.board.setPiece({x: pData.x, y: pData.y}, piece);
                
                // Reconstruct special arrays (like homelessMen)
                if (pData.type === PIECE_TYPES.HOMELESS_MAN) {
                    this.specialAbilities.homelessMen.push({position: {x: pData.x, y: pData.y}, color: pData.color});
                }
            }
        });

        // Update UI Elements
        this.updatePieceBar();
        this.updateRageDisplay();
        this.updateSlotUI();
        this.checkOpening();
        this.checkGameStatus();
        
        // Show the game screen
        this.showScreen('game-screen');
        this.updateUI();
    }

    // ==========================================
    // 🎰 PAWN'S GAMBLE QUICK-SLOT 🎰
    // ==========================================
    
    updateSlotUI() {
        const spinsDisplay = document.getElementById('slot-spins-left');
        if (spinsDisplay) {
            spinsDisplay.textContent = `Spins: ${this.slotSpins[this.currentTurn]}`;
        }
    }

    async playSlotMachine() 
    
    {
        // --- MULTIPLAYER ROUTING ---
        if (this.network && this.network.connection) {
            if (this.currentTurn === 'black' && this.network.isHost) return;
            if (this.currentTurn === 'white' && !this.network.isHost) return;
            
            if (!this.network.isHost) {
                this.network.sendAction('SPIN_SLOT');
                return; 
            }
        }

        if (this.isSpinning) return; // Prevent spam-clicking
        
        // 1. Check if out of spins
        if (this.slotSpins[this.currentTurn] <= 0) {
            if (this.pieceBar[this.currentTurn] > 0) {
                if (confirm("You are out of spins! Sacrifice 1 piece from your Piece Bar to your opponent for +3 extra spins?")) {
                    const oppColor = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
                    
                    // Sacrifice math
                    this.pieceBar[this.currentTurn]--;
                    if (this.pieceBar[oppColor] < 8) this.pieceBar[oppColor]++;
                    this.updatePieceBar();
                    
                    this.slotSpins[this.currentTurn] += 3;
                    this.updateSlotUI();
                } else {
                    return; // Cancelled sacrifice
                }
            } else {
                this.setGameStatus("No spins left and no pieces to sacrifice!");
                return;
            }
        }

        // 2. Check for Rage cost
        if (this.rage[this.currentTurn] < 1) {
            this.setGameStatus("Not enough Rage to spin!");
            return;
        }
// MULTIPLAYER SECURITY: Only the active player can spin
        if (this.network && this.network.connection) {
            if (this.currentTurn === 'black' && this.network.isHost) return;
            if (this.currentTurn === 'white' && !this.network.isHost) return;
        }
        // 3. Process cost and start spin
        this.isSpinning = true;
        this.rage[this.currentTurn] -= 1;
        this.slotSpins[this.currentTurn] -= 1;
        this.updateRageDisplay();
        this.updateSlotUI();

        // Play Sound
        this.audio.spin.play().catch(e => console.log('Audio error:', e));

        const display = document.getElementById('slot-display');
        const icons = ['☢️', '♛', '♜', '♞', '♟️', '❌', '🍒', '💎'];
        
        // Spin Animation (cycles random icons quickly)
        for (let i = 0; i < 30; i++) { // <-- Changed from 15 to 30
            await new Promise(r => setTimeout(r, 60));
            const c1 = icons[Math.floor(Math.random() * icons.length)];
            const c2 = icons[Math.floor(Math.random() * icons.length)];
            const c3 = icons[Math.floor(Math.random() * icons.length)];
            display.textContent = `[ ${c1} | ${c2} | ${c3} ]`;
        }

        // 4. Calculate Final Result (Balanced to exactly 6% House Edge)
        const roll = Math.floor(Math.random() * 1000) + 1;
        let payout = 0;
        let symbols = "";

        if (roll <= 2) { 
            payout = 20; 
            symbols = "[ ☢️ | ☢️ | ☢️ ]"; 
            display.style.color = "#FF5722";
        } else if (roll <= 12) { 
            payout = 10; 
            symbols = "[ ♛ | ♛ | ♛ ]"; 
            display.style.color = "#E91E63";
        } else if (roll <= 52) { 
            payout = 5; 
            symbols = "[ ♜ | ♜ | ♜ ]"; 
            display.style.color = "#9C27B0";
        } else if (roll <= 152) { 
            payout = 3; 
            symbols = "[ ♞ | ♞ | ♞ ]"; 
            display.style.color = "#4CAF50";
        } else if (roll <= 452) { 
            payout = 1; 
            symbols = "[ ♟️ | ♟️ | ❌ ]"; 
            display.style.color = "#FF9800";
        } else { 
            payout = 0; 
            const loseCombos = ["[ ❌ | 🍒 | ♟️ ]", "[ ♞ | ❌ | ♛ ]", "[ 🍒 | 💎 | ❌ ]", "[ ♟️ | ♜ | ❌ ]"];
            symbols = loseCombos[Math.floor(Math.random() * loseCombos.length)];
            display.style.color = "#333";
        }

        display.textContent = symbols;
        
        // 5. Reward Payout & Flash UI
        if (payout > 0) {
            this.rage[this.currentTurn] += payout;
            this.updateRageDisplay();
            display.style.textShadow = "0 0 10px " + display.style.color;
            setTimeout(() => { display.style.textShadow = "none"; display.style.color = "#333"; }, 1500);
        } else {
            display.style.textShadow = "0 0 10px #f44336";
            setTimeout(() => { display.style.textShadow = "none"; display.style.color = "#333"; }, 1500);
        }

        this.isSpinning = false;

        // --- MULTIPLAYER SYNC ---
        if (this.network && this.network.connection) {
            if (this.network.isHost) this.network.broadcastState();
            else this.network.sendAction('SYNC_SLOT_MACHINE', { payout: payout, cost: 1 });
        }
    }

    async placeQueen() {
        return new Promise((resolve) => {
            const dialog = document.createElement('div');
            dialog.style.cssText = `
                position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%);
                background: #E91E63; color: white; padding: 30px; border-radius: 15px;
                box-shadow: 0 6px 25px rgba(0,0,0,0.4); z-index: 3000; text-align: center;
                font-family: Arial, sans-serif; font-size: 20px; font-weight: bold; border: 3px solid #C2185B;
            `;

            dialog.innerHTML = `
                <div style="font-size: 24px; margin-bottom: 15px; color: #FFF;">👑 QUEEN PLACEMENT 👑</div>
                <div style="font-size: 18px; margin-bottom: 15px;">Click any highlighted empty square to place your Queen</div>
            `;
            document.body.appendChild(dialog);

            const squares = document.querySelectorAll('.square');
            let hasValidSquares = false;
            const cleanupList = [];

            const cleanup = () => {
                cleanupList.forEach(fn => fn());
                squares.forEach(s => s.classList.remove('valid-placement'));
                if (dialog.parentNode) dialog.remove();
            };

            squares.forEach(square => {
                const x = parseInt(square.dataset.x);
                const y = parseInt(square.dataset.y);

                if (!this.board.getPiece({x, y})) {
                    square.classList.add('valid-placement');
                    hasValidSquares = true;

                    const clickHandler = (e) => {
                        e.stopPropagation();
                        this.board.setPiece({x, y}, new Queen(this.currentTurn));
                        cleanup();
                        this.updateUI();
                        resolve();
                    };

                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });

            if (!hasValidSquares) {
                setTimeout(() => { cleanup(); resolve(); }, 3000);
            }
        });
    }
    isLiabilityZone(pos, colorToProtect) {
        for (let y = 0; y < 8; y++) {
            for (let x = 0; x < 8; x++) {
                const p = this.board.getPiece({x, y});
                // Saul creates a 3x3 zone if stationary for 2+ turns
                if (p && p.type === PIECE_TYPES.SAUL_GOODMAN && p.color === colorToProtect && p.stationaryTurns >= 2) {
                    if (Math.abs(pos.x - x) <= 1 && Math.abs(pos.y - y) <= 1) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
    async triggerFBIRaid() {
    this.audio.fbi.play().catch(e => console.log(e));
    
    const enemyColor = this.currentTurn === COLORS.WHITE ? COLORS.BLACK : COLORS.WHITE;
    const validTargets = [];

    // Gather all valid enemy pieces (bypasses Saul's protection!)
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const p = this.board.getPiece({x, y});
            if (p && p.color === enemyColor && p.type !== PIECE_TYPES.WALL) {
                validTargets.push({x, y, piece: p});
            }
        }
    }

    if (validTargets.length === 0) return;

    // Determine how many to raid
    const raidCount = validTargets.length >= 10 ? 3 : 2;
    const targets = [];
    
    // Pick random targets
    while (targets.length < raidCount && validTargets.length > 0) {
        const idx = Math.floor(Math.random() * validTargets.length);
        targets.push(validTargets.splice(idx, 1)[0]);
    }

    const boardElement = document.querySelector('.board');
    if (!boardElement) return;

    // Animate each raid
    targets.forEach((target, index) => {
        setTimeout(() => {
            const targetSquare = document.querySelector(`[data-x="${target.x}"][data-y="${target.y}"]`);
            if (!targetSquare) return;
            const rect = targetSquare.getBoundingClientRect();

            // Create FBI Sprite
            const fbiSprite = document.createElement('img');
            fbiSprite.src = 'images/misc/fbi.png'; // Make sure you have an fbi.png!
            fbiSprite.style.cssText = `
                position: fixed; width: 60px; height: 60px;
                left: -100px; top: ${rect.top}px; z-index: 6000;
                transition: all 0.8s cubic-bezier(0.25, 1, 0.5, 1);
            `;
            document.body.appendChild(fbiSprite);

            // 1. Move FBI to the piece
            setTimeout(() => {
                fbiSprite.style.left = `${rect.left}px`;
            }, 50);

            // 2. Carry the piece away
            setTimeout(() => {
                // Kill the piece in the game logic
                this.board.setPiece({x: target.x, y: target.y}, null);
                this.updateUI(); 

                // Add a visual indicator of the piece being carried away
                const arrestedPiece = document.createElement('div');
                arrestedPiece.textContent = '🚔';
                arrestedPiece.style.cssText = `
                    position: fixed; font-size: 40px; 
                    left: ${rect.left}px; top: ${rect.top}px; z-index: 6001;
                    transition: all 1s ease-in;
                `;
                document.body.appendChild(arrestedPiece);

                // Both run away off-screen
                fbiSprite.style.transition = 'all 1s ease-in';
                fbiSprite.style.left = `${window.innerWidth + 100}px`;
                arrestedPiece.style.left = `${window.innerWidth + 100}px`;

                setTimeout(() => {
                    fbiSprite.remove();
                    arrestedPiece.remove();
                }, 1000);
            }, 1500); // Waits at the square for 1.5 seconds

        }, index * 400); // Stagger the raids slightly
    });

    // Wait for animations to clear
    await new Promise(r => setTimeout(r, 3000));
}
    // Add this anywhere inside the Game class (e.g., near isLiabilityZone)
    isWaifuTrapped(pos, pieceColor) {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const adj = {x: pos.x + dx, y: pos.y + dy};
                if (this.board.isValidPosition(adj)) {
                    const p = this.board.getPiece(adj);
                    if (p && p.type === PIECE_TYPES.WAIFU && p.color !== pieceColor) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
// --- Add the bypass lock inside _universalPlacement ---
    async _universalPlacement(PieceClass, customStyles, titleText, descText) {
        return new Promise((resolve) => {
            if (this.network && !this.network.isHost && this.currentTurn === 'white') {
                resolve(); return;
            }
            if (this.network && this.network.isHost && this.currentTurn === 'black') {
                this.network.pendingPlacementResolve = (data) => {
                    if (!data || !data.coords) { resolve(); return; }
                    const piece = new PieceClass('black');
                    this.board.setPiece(data.coords, piece);
                    if (piece.type === PIECE_TYPES.HOMELESS_MAN) this.specialAbilities.homelessMen.push({position: data.coords, color: 'black'});
                    if (piece.type === PIECE_TYPES.IMPOSTOR) this.audio.vent.play().catch(e=>console.log(e));
                    this.updateUI(); resolve();
                }; return;
            }

            const dialog = document.createElement('div');
            dialog.style.cssText = `position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); padding: 25px; z-index: 3000; text-align: center; min-width: 300px; ${customStyles}`;
            dialog.innerHTML = `<div style="font-size: 24px; font-weight:bold; margin-bottom: 10px;">${titleText}</div><div style="font-size: 16px;">${descText}</div>`;
            document.body.appendChild(dialog);

            const cleanupList = [];
            const cleanup = () => {
                if (dialog) dialog.remove();
                document.querySelectorAll('.square').forEach(s => s.classList.remove('valid-placement'));
                cleanupList.forEach(fn => fn());
            };

            let squaresFound = false;
            document.querySelectorAll('.square').forEach(square => {
                const x = parseInt(square.dataset.x), y = parseInt(square.dataset.y);
                if (!this.board.getPiece({x, y})) {
                    squaresFound = true;
                    square.classList.add('valid-placement');
                    const clickHandler = (e) => {
                        e.stopPropagation(); cleanup();
                        if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: {x, y} });
                        else {
                            const piece = new PieceClass(this.currentTurn);
                            this.board.setPiece({x, y}, piece);
                            if (piece.type === PIECE_TYPES.HOMELESS_MAN) this.specialAbilities.homelessMen.push({position: {x, y}, color: this.currentTurn});
                            if (piece.type === PIECE_TYPES.IMPOSTOR) this.audio.vent.play().catch(e=>console.log(e));
                            this.updateUI();
                        }
                        resolve();
                    };
                    square.addEventListener('click', clickHandler);
                    cleanupList.push(() => square.removeEventListener('click', clickHandler));
                }
            });

            if (!squaresFound) {
                dialog.innerHTML = `<div style="font-size: 20px;">No empty squares available!</div>`;
                setTimeout(() => { 
                    cleanup(); 
                    if (this.network && !this.network.isHost) this.network.sendAction('PLACEMENT_CHOSEN', { coords: null });
                    resolve(); 
                }, 2000);
            }
        });
    }
    triggerKirkifiedMeme() {
        this.audio.kirk.play().catch(e => console.log(e));
        
        const kirkImg = document.createElement('img');
        kirkImg.src = 'images/misc/kirk.png';
        kirkImg.style.cssText = `
            position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
            z-index: 9999; max-width: 80vw; max-height: 80vh; pointer-events: none;
            animation: popIn 0.5s ease-out;
        `;
        document.body.appendChild(kirkImg);
        setTimeout(() => { kirkImg.remove(); }, 2000);

        // Sets the duration to 3 full rounds (6 half-turns)
        this.kirkTurnsLeft = 6; 
        this.updateUI();
        if (this.network && this.network.isHost) this.network.broadcastState();
    }

 async placeImpostor() { return this._universalPlacement(Impostor, `background: #111; color: #ff1744; border: 3px solid #ff1744; border-radius: 15px; font-family: sans-serif; letter-spacing: 2px; box-shadow: inset 0 0 20px rgba(255, 23, 68, 0.5);`, `🔪 THERE IS AN IMPOSTOR 🔪`, `Place the Impostor safely into the vents...`); }

    updateDebugMarker() {
        const marker = document.getElementById('opponentDebugWarning');
        
        if (marker) {
            if (this.opponentDebugMode) {
                marker.classList.remove('hidden');
            } else {
                marker.classList.add('hidden');
            }
        }
    }
    
    isLocalPlayersTurn() {
    // If playing locally (no network), it's always "their" turn to click
    if (!this.network || !this.network.connection) return true; 
    
    // If online, check if the current turn matches the local client's role
    return (this.currentTurn === 'white' && this.network.isHost) || 
           (this.currentTurn === 'black' && !this.network.isHost);
}
    requestTakeback() {
        if (this.moveHistory && this.moveHistory.length === 0) return;

        if (this.network && this.network.connection) {
            // Multiplayer: Send a request to the other player
            this.setGameStatus("Takeback requested... waiting for opponent.");
            if (this.network.isHost) {
                this.network.sendHostAction('TAKEBACK_REQUEST');
            } else {
                this.network.sendAction('TAKEBACK_REQUEST');
            }
        } else {
            // Local play: Just undo immediately
            this.undoLastMove();
        }
    }
}
    
// Start the game when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new Game();
});
